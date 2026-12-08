/**
 * Deleting a hospital from the admin Hospitals tab, with a choice for everything linked to it.
 *
 * Links are found from the database's own foreign keys, so a table that points at hospitals is never
 * missed. For each kind of linked record the admin chooses what happens:
 *   unlink  clear the link (the records stay, with no hospital)
 *   move    point the records at another hospital
 *   delete  delete the records with the hospital (only for records that are the hospital's own:
 *           doctor affiliations, listing packages, sign-in accounts, and anything the database
 *           already deletes with it)
 * Everything runs as one transaction: if any step fails, nothing is changed.
 */
import { sql } from "drizzle-orm";

import type { db as AppDb } from "@/db/client";

type Db = typeof AppDb;

export type LinkAction = "unlink" | "move" | "delete";

export type LinkGroup = {
  /** "table.column": what the admin's choice is keyed by */
  key: string;
  table: string;
  column: string;
  label: string;
  count: number;
  options: LinkAction[];
  defaultAction: LinkAction;
  /** a few of the linked records, described without personal details, so the admin can see what they are */
  samples: string[];
};

const LABELS: Record<string, string> = {
  doctors: "Doctors (their main hospital)",
  doctor_hospital_affiliations: "Doctor affiliations",
  hospital_listing_packages: "Listing packages",
  hospital_accounts: "Hospital sign-in accounts",
  appointments: "Appointments",
  leads: "Leads",
  patient_reviews: "Patient reviews",
  provider_agreements: "Network agreements",
  opd_tokens: "OPD tokens",
  provider_staff: "Hospital staff accounts",
  appointment_slots: "Appointment slots",
  hospital_subscriptions: "Hospital subscriptions",
  subscription_usage: "Subscription usage records",
  usage_topups: "Usage top-ups",
  payment_transactions: "Payments",
  commission_entries: "Commissions",
  billable_events: "Billable events",
  patient_record_access: "Patient record access grants",
  ingestion_hospital_candidates: "Ingestion matches",
  mt_price_ranges: "Medical Tourism prices",
  mt_hospital_profiles: "Medical Tourism profile (old copy)",
  mt_enquiries: "Medical Tourism enquiries",
};
const humanise = (table: string) => LABELS[table] ?? table.replace(/_/g, " ");

/**
 * Records that belong to the hospital itself (its queue tokens, staff, slots, subscriptions, prices…), so
 * deleting them with it is a sensible choice. Patient, appointment, lead, payment and commission records
 * are never offered for deletion here: they can only be unlinked or moved.
 */
const OWN_RECORDS = new Set([
  "doctor_hospital_affiliations", "hospital_listing_packages", "hospital_accounts",
  "opd_tokens", "provider_staff", "appointment_slots",
  "hospital_subscriptions", "subscription_usage", "usage_topups",
  "mt_price_ranges", "mt_hospital_profiles",
]);

// How to describe one linked record in a few words. Never a patient name or phone number.
const SAMPLE_LABEL: Record<string, string> = {
  doctors: "full_name",
  doctor_hospital_affiliations: "COALESCE((SELECT full_name FROM doctors d WHERE d.id = doctor_id), substr(id, 1, 8))",
  hospital_accounts: "contact_name || ' (' || email || ')'",
  opd_tokens: "'Token ' || token_number || ' · ' || status",
  appointments: "status || ' · ' || COALESCE(date(scheduled_at / 1000, 'unixepoch'), 'no date')",
  leads: "COALESCE(status, 'lead') || ' · ' || substr(id, 1, 8)",
};
const SAMPLE_LIMIT = 8;

const quote = (name: string) => `"${name.replace(/"/g, "")}"`;

type Ref = { table: string; column: string; rule: string; nullable: boolean };

async function findRefs(db: Db): Promise<Ref[]> {
  const tables = (await db.all(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)) as { name: string }[];
  const refs: Ref[] = [];
  for (const { name } of tables) {
    if (name === "hospitals") continue;
    const keys = (await db.all(sql.raw(`PRAGMA foreign_key_list(${quote(name)})`))) as { table: string; from: string; on_delete: string }[];
    const mine = keys.filter((key) => key.table === "hospitals");
    if (!mine.length) continue;
    const columns = (await db.all(sql.raw(`PRAGMA table_info(${quote(name)})`))) as { name: string; notnull: number }[];
    for (const key of mine) {
      refs.push({ table: name, column: key.from, rule: String(key.on_delete).toUpperCase(), nullable: !columns.find((c) => c.name === key.from)?.notnull });
    }
  }

  // Columns that hold a hospital id but have no declared link (the Medical Tourism tables are like this).
  // The database would never object to these, so they would be left pointing at a hospital that is gone.
  for (const { name } of tables) {
    if (name === "hospitals") continue;
    const columns = (await db.all(sql.raw(`PRAGMA table_info(${quote(name)})`))) as { name: string; notnull: number }[];
    for (const column of columns) {
      if (/(^|_)hospital_id$/.test(column.name) && !refs.some((ref) => ref.table === name && ref.column === column.name)) {
        refs.push({ table: name, column: column.name, rule: "NONE", nullable: !column.notnull });
      }
    }
  }
  return refs;
}

/** A few linked records in plain words; falls back to a short id if a table has no known description. */
async function sampleLabels(db: Db, ref: Ref, id: string): Promise<string[]> {
  const run = async (expression: string) => {
    const rows = (await db.all(sql`SELECT ${sql.raw(expression)} AS label FROM ${sql.raw(quote(ref.table))} WHERE ${sql.raw(quote(ref.column))} = ${id} LIMIT ${SAMPLE_LIMIT}`)) as { label: unknown }[];
    return rows.map((row) => String(row.label ?? "")).filter(Boolean);
  };
  try {
    return await run(SAMPLE_LABEL[ref.table] ?? "substr(id, 1, 8)");
  } catch {
    try { return await run("substr(id, 1, 8)"); } catch { return []; }
  }
}

/** What is linked to a hospital, and the choices for each kind. Read only. */
export async function previewHospitalDelete(db: Db, id: string): Promise<{ groups: LinkGroup[] }> {
  const groups: LinkGroup[] = [];
  for (const ref of await findRefs(db)) {
    const [{ n }] = (await db.all(sql`SELECT COUNT(*) AS n FROM ${sql.raw(quote(ref.table))} WHERE ${sql.raw(quote(ref.column))} = ${id}`)) as { n: number }[];
    if (!n) continue;
    const canDelete = OWN_RECORDS.has(ref.table) || ref.rule === "CASCADE";
    const options: LinkAction[] = [...(ref.nullable ? (["unlink"] as const) : []), "move", ...(canDelete ? (["delete"] as const) : [])];
    groups.push({
      key: `${ref.table}.${ref.column}`,
      table: ref.table,
      column: ref.column,
      label: humanise(ref.table),
      count: n,
      options,
      defaultAction: canDelete ? "delete" : ref.nullable ? "unlink" : "move",
      samples: await sampleLabels(db, ref, id),
    });
  }
  return { groups };
}

export type DeleteHospitalResult = { ok: true } | { ok: false; reason: string };

export async function deleteHospital(
  db: Db,
  id: string,
  choices: Record<string, LinkAction> = {},
  moveTo?: string | null,
): Promise<DeleteHospitalResult> {
  const { groups } = await previewHospitalDelete(db, id);

  // every kind of linked record needs a valid choice; nothing is decided silently
  for (const group of groups) {
    const action = choices[group.key];
    if (!action) return { ok: false, reason: `Choose what to do with the ${group.label.toLowerCase()} (${group.count}).` };
    if (!group.options.includes(action)) return { ok: false, reason: `"${action}" is not possible for the ${group.label.toLowerCase()}.` };
  }
  const moving = groups.filter((group) => choices[group.key] === "move");
  if (moving.length) {
    if (!moveTo || moveTo === id) return { ok: false, reason: "Choose the hospital to move the records to." };
    const [{ n }] = (await db.all(sql`SELECT COUNT(*) AS n FROM hospitals WHERE id = ${moveTo}`)) as { n: number }[];
    if (!n) return { ok: false, reason: "The hospital to move the records to was not found." };
  }

  // Records can point at each other (a usage record at its subscription), so the database is told to
  // check its links when the whole change is finished, not after each step
  const statements = [db.run(sql`PRAGMA defer_foreign_keys = ON`)];
  statements.push(...groups.map((group) => {
    const table = sql.raw(quote(group.table));
    const column = sql.raw(quote(group.column));
    const action = choices[group.key];
    if (action === "delete") return db.run(sql`DELETE FROM ${table} WHERE ${column} = ${id}`);
    if (action === "move") return db.run(sql`UPDATE ${table} SET ${column} = ${moveTo} WHERE ${column} = ${id}`);
    return db.run(sql`UPDATE ${table} SET ${column} = NULL WHERE ${column} = ${id}`);
  }));
  statements.push(db.run(sql`DELETE FROM hospitals WHERE id = ${id}`));

  try {
    // one transaction: all of it, or none of it
    await db.batch(statements as unknown as Parameters<Db["batch"]>[0]);
  } catch (error) {
    const text = `${error instanceof Error ? error.message : ""} ${(error as { cause?: { message?: string } })?.cause?.message ?? ""}`;
    if (/UNIQUE/i.test(text)) return { ok: false, reason: "Some records could not be moved because the other hospital already has the same ones. Choose unlink or delete for them instead." };
    if (/FOREIGN KEY|SQLITE_CONSTRAINT/i.test(text)) return { ok: false, reason: "The hospital is still linked to other records, so it cannot be deleted. Mark it inactive instead." };
    throw error;
  }
  return { ok: true };
}
