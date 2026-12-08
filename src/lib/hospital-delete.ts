/**
 * Deleting a hospital from the admin Hospitals tab.
 *
 * The hospital's own links are cleaned up first: doctor affiliations, listing packages, and each doctor's
 * "main hospital" pointer (the doctor stays; only the pointer is cleared). A hospital that has a sign-in
 * account is refused, because that is a person's access, not clutter. Anything else still linked to it
 * (appointments, leads, reviews…) makes the database refuse; the whole delete is then undone and a clear
 * reason is returned. Marking the hospital inactive is the way to hide it in that case.
 */
import { count, eq, sql } from "drizzle-orm";

import { doctorHospitalAffiliations, doctors, hospitalAccounts, hospitalListingPackages, hospitals } from "@/db/schema";
import type { db as AppDb } from "@/db/client";

type Db = typeof AppDb;

export type LinkedCount = { label: string; count: number };

export type HospitalDeletePreview = {
  /** doctors whose "main hospital" is this one; they stay, only the pointer is cleared */
  unlinkedDoctors: number;
  /** records that are deleted together with the hospital */
  alsoDeleted: LinkedCount[];
  /** records that must be kept: the hospital cannot be deleted while these exist */
  blockers: LinkedCount[];
};

// handled by deleteHospital itself
const CLEANED = new Set(["doctors", "doctor_hospital_affiliations", "hospital_listing_packages"]);
const humanise = (table: string) => table.replace(/_/g, " ");

/**
 * Everything that is linked to a hospital, found from the database's own foreign keys, so a new
 * table that points at hospitals is never missed. Read only.
 */
export async function previewHospitalDelete(db: Db, id: string): Promise<HospitalDeletePreview> {
  const tables = (await db.all(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)) as { name: string }[];
  const refs: { table: string; column: string; rule: string }[] = [];
  for (const { name } of tables) {
    const keys = (await db.all(sql.raw(`PRAGMA foreign_key_list("${name.replace(/"/g, "")}")`))) as { table: string; from: string; on_delete: string }[];
    for (const key of keys) if (key.table === "hospitals") refs.push({ table: name, column: key.from, rule: String(key.on_delete).toUpperCase() });
  }

  const alsoDeleted: LinkedCount[] = [];
  const blockers: LinkedCount[] = [];
  let unlinkedDoctors = 0;
  for (const ref of refs) {
    const [{ n }] = (await db.all(sql`SELECT COUNT(*) AS n FROM ${sql.raw(`"${ref.table}"`)} WHERE ${sql.raw(`"${ref.column}"`)} = ${id}`)) as { n: number }[];
    if (!n) continue;
    if (ref.table === "doctors") unlinkedDoctors += n;
    else if (CLEANED.has(ref.table) || ref.rule === "CASCADE") alsoDeleted.push({ label: humanise(ref.table), count: n });
    else blockers.push({ label: humanise(ref.table), count: n });
  }
  return { unlinkedDoctors, alsoDeleted, blockers };
}

export type DeleteHospitalResult =
  | { ok: true; unlinkedDoctors: number }
  | { ok: false; reason: string };

export async function deleteHospital(db: Db, id: string): Promise<DeleteHospitalResult> {
  const [{ accounts }] = await db.select({ accounts: count() }).from(hospitalAccounts).where(eq(hospitalAccounts.hospitalId, id));
  if (accounts > 0) {
    return { ok: false, reason: `This hospital has ${accounts} sign-in account${accounts === 1 ? "" : "s"}. Remove ${accounts === 1 ? "it" : "them"} first, or mark the hospital inactive instead.` };
  }

  const [{ linked }] = await db.select({ linked: count() }).from(doctors).where(eq(doctors.hospitalId, id));

  try {
    // one transaction: if the hospital itself cannot be deleted, nothing above is kept
    await db.batch([
      db.delete(doctorHospitalAffiliations).where(eq(doctorHospitalAffiliations.hospitalId, id)),
      db.delete(hospitalListingPackages).where(eq(hospitalListingPackages.hospitalId, id)),
      db.update(doctors).set({ hospitalId: null }).where(eq(doctors.hospitalId, id)),
      db.delete(hospitals).where(eq(hospitals.id, id)),
    ]);
  } catch (error) {
    const text = `${error instanceof Error ? error.message : ""} ${(error as { cause?: { message?: string } })?.cause?.message ?? ""}`;
    if (/FOREIGN KEY|SQLITE_CONSTRAINT/i.test(text)) {
      return { ok: false, reason: "This hospital is still linked to other records (such as appointments, leads or reviews), so it cannot be deleted. Mark it inactive instead." };
    }
    throw error;
  }
  return { ok: true, unlinkedDoctors: linked };
}
