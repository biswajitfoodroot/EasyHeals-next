/**
 * Keeping website hospitals and the CRM's hospital master in step (plan items 40 and 41).
 *
 *  - Matching: suggested pairs by name and city; a person confirms or rejects each one.
 *  - Sending: only when a person presses the button, for one hospital or several. The CRM hospital is
 *    created if it is not there (never twice). For a signed hospital a payout rule is added only if
 *    the CRM has none: the CRM wins on payouts.
 *  - Checking: once a day the CRM's booking contacts are copied here and differences are listed.
 * Nothing in the CRM is edited or deleted.
 */
import { and, eq, inArray, isNotNull, lt } from "drizzle-orm";

import { hospitalCrmSync, hospitalNetworkTerms } from "@/db/onboarding-schema";
import { hospitals, providerAgreements } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { CrmError, type CrmClient, type CrmHospitalRecord } from "@/lib/medical-tourism/server/crm-client";
import { matchCrmHospital } from "@/lib/medical-tourism/server/crm-delivery";
import { canonicalCity } from "@/lib/city-aliases";
import { agreementState, currentAgreement } from "@/lib/onboarding/rules";
import { OnboardingError } from "@/lib/onboarding/actions";
import { loadHospitalContacts } from "@/lib/onboarding/data";

type Db = typeof AppDb;

const GENERIC = new Set(["hospital", "hospitals", "the", "and", "of", "pvt", "ltd", "private", "limited", "clinic", "centre", "center"]);
const words = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !GENERIC.has(w));
const cityKey = (value: string | null) => (value ? canonicalCity(value.trim()).toLowerCase() : "");

export type Suggestion = { crmId: string; name: string; city: string | null; exact: boolean };

/**
 * The CRM records that could be this hospital, best first. "Exact" is the same rule used for leads;
 * the others share most of the name's words in the same city and need a closer look.
 */
export function suggestMatches(hospital: { name: string; city: string | null }, records: CrmHospitalRecord[], rejected: string[] = []): Suggestion[] {
  const open = records.filter((r) => !rejected.includes(r.id));
  const exact = matchCrmHospital(open, hospital.name, hospital.city);
  const mine = new Set(words(hospital.name));
  const close = open
    .filter((r) => r.id !== exact?.id && (!r.city || !hospital.city || cityKey(r.city) === cityKey(hospital.city)))
    .map((r) => {
      const theirs = new Set(words(r.name));
      const shared = [...mine].filter((w) => theirs.has(w)).length;
      return { record: r, score: shared / Math.max(1, new Set([...mine, ...theirs]).size) };
    })
    .filter((c) => c.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  return [
    ...(exact ? [{ crmId: exact.id, name: exact.name, city: exact.city, exact: true }] : []),
    ...close.map((c) => ({ crmId: c.record.id, name: c.record.name, city: c.record.city, exact: false })),
  ];
}

export type MatchRow = { hospitalId: string; name: string; city: string; network: boolean; suggestions: Suggestion[] };

/** Website hospitals with no confirmed CRM record, network hospitals first. */
export async function loadUnlinked(db: Db, crm: CrmClient): Promise<{ rows: MatchRow[]; linked: number; total: number }> {
  const [all, records, sync, agreements] = await Promise.all([
    db.select({ id: hospitals.id, name: hospitals.name, city: hospitals.city, crmHospitalId: hospitals.crmHospitalId }).from(hospitals).where(eq(hospitals.isActive, true)),
    crm.allHospitals(),
    db.select({ hospitalId: hospitalCrmSync.hospitalId, rejected: hospitalCrmSync.rejectedCrmIds }).from(hospitalCrmSync),
    db.select({ hospitalId: providerAgreements.hospitalId }).from(providerAgreements).where(and(eq(providerAgreements.status, "accepted"), isNotNull(providerAgreements.tierCode))),
  ]);
  const rejected = new Map(sync.map((s) => [s.hospitalId, s.rejected]));
  const network = new Set(agreements.map((a) => a.hospitalId));
  const taken = new Set(all.map((h) => h.crmHospitalId).filter(Boolean));
  const free = records.filter((r) => !taken.has(r.id));
  const rows = all
    .filter((h) => !h.crmHospitalId)
    .map((h) => ({ hospitalId: h.id, name: h.name, city: h.city, network: network.has(h.id), suggestions: suggestMatches(h, free, rejected.get(h.id) ?? []) }))
    .sort((a, b) => Number(b.network) - Number(a.network) || Number(b.suggestions.length > 0) - Number(a.suggestions.length > 0) || a.name.localeCompare(b.name));
  return { rows, linked: all.length - rows.length, total: all.length };
}

async function upsertSync(db: Db, hospitalId: string, values: Partial<typeof hospitalCrmSync.$inferInsert>, now: Date) {
  await db
    .insert(hospitalCrmSync)
    .values({ hospitalId, ...values, updatedAt: now })
    .onConflictDoUpdate({ target: hospitalCrmSync.hospitalId, set: { ...values, updatedAt: now } });
}

export async function confirmMatch(db: Db, hospitalId: string, crmId: string, actorId: string, now = new Date()): Promise<void> {
  const [other] = await db.select({ id: hospitals.id, name: hospitals.name }).from(hospitals).where(eq(hospitals.crmHospitalId, crmId)).limit(1);
  if (other && other.id !== hospitalId) throw new OnboardingError(`That CRM hospital is already linked to ${other.name}`);
  await db.update(hospitals).set({ crmHospitalId: crmId, updatedAt: now }).where(eq(hospitals.id, hospitalId));
  await upsertSync(db, hospitalId, { updatedBy: actorId }, now);
}

export async function rejectMatch(db: Db, hospitalId: string, crmId: string, actorId: string, now = new Date()): Promise<void> {
  const [held] = await db.select({ rejected: hospitalCrmSync.rejectedCrmIds }).from(hospitalCrmSync).where(eq(hospitalCrmSync.hospitalId, hospitalId)).limit(1);
  await upsertSync(db, hospitalId, { rejectedCrmIds: [...new Set([...(held?.rejected ?? []), crmId])], updatedBy: actorId }, now);
}

/**
 * Puts a hospital into the CRM. Safe to repeat: an existing record is linked, not duplicated,
 * and a payout rule is only added where there is none.
 */
export async function sendHospitalToCrm(db: Db, crm: CrmClient, hospitalId: string, actorId: string | null, now = new Date()): Promise<{ ok: boolean; message: string }> {
  const [hospital] = await db.select().from(hospitals).where(eq(hospitals.id, hospitalId)).limit(1);
  if (!hospital) throw new OnboardingError("Hospital not found");
  const agreements = await db.select({ status: providerAgreements.status, tierCode: providerAgreements.tierCode }).from(providerAgreements).where(eq(providerAgreements.hospitalId, hospitalId));
  if (!hospital.isActive) throw new OnboardingError("Approve this hospital before sending it to the CRM");
  const signed = agreementState(currentAgreement(agreements)) === "signed";
  const [terms] = await db.select().from(hospitalNetworkTerms).where(eq(hospitalNetworkTerms.hospitalId, hospitalId)).limit(1);
  const [held] = await db.select().from(hospitalCrmSync).where(eq(hospitalCrmSync.hospitalId, hospitalId)).limit(1);

  try {
    let crmId = hospital.crmHospitalId;
    let created = false;
    if (!crmId) {
      const suggestions = suggestMatches(hospital, await crm.allHospitals(), held?.rejectedCrmIds ?? []);
      const exact = suggestions.find((s) => s.exact);
      // a likely record that is not certain needs a person, or the CRM ends up with two
      if (!exact && suggestions.length) throw new OnboardingError("The CRM has similar hospitals. Confirm or reject them under CRM matching first.");
      if (exact) crmId = exact.crmId;
      else {
        // a claim that nobody has verified is never passed on as the hospital's contact
        const person = (await loadHospitalContacts(db, hospitalId)).find((c) => !c.from.startsWith("Claim"));
        const phone = person?.phone || hospital.phone;
        const email = [person?.email, hospital.email].find((e) => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
        crmId = (await crm.createHospital({
          name: hospital.name,
          city: hospital.city,
          ...(hospital.state ? { state: hospital.state } : {}),
          ...(hospital.addressLine1 ? { address: hospital.addressLine1 } : {}),
          ...(hospital.website ? { website: hospital.website } : {}),
          ...(person?.name ? { contactPerson: person.name } : {}),
          ...(phone ? { contactPhone: phone } : {}),
          ...(email ? { contactEmail: email } : {}),
        })).id;
        created = true;
      }
      await db.update(hospitals).set({ crmHospitalId: crmId, updatedAt: now }).where(eq(hospitals.id, hospitalId));
    }

    const notes: string[] = [created ? "Hospital created in the CRM." : "Linked to the CRM hospital."];
    const percents = [...new Set([terms?.domestic ? terms.domesticPercent : null, terms?.international ? terms.internationalPercent : null].filter((p): p is number => typeof p === "number"))];
    if (!signed) notes.push("No payout rule: the agreement is not signed yet.");
    else if ((await crm.payoutCount(crmId)) > 0) notes.push("The CRM already has payout rules; they were left as they are.");
    else if (percents.length === 1) {
      await crm.createPayout(crmId, percents[0]!, "From the website network agreement");
      notes.push(`Payout rule of ${percents[0]}% added.`);
    } else if (percents.length > 1) {
      // the CRM has no India / international split, so two rates must be entered by a person
      notes.push(`Enter the payout rules in the CRM: ${terms!.domesticPercent}% for patients in India, ${terms!.internationalPercent}% international.`);
    }
    const message = notes.join(" ");
    await upsertSync(db, hospitalId, { pushStatus: "sent", pushMessage: message, pushedAt: now, pushAttempts: 0, ...(actorId ? { updatedBy: actorId } : {}) }, now);
    return { ok: true, message };
  } catch (error) {
    if (error instanceof OnboardingError) throw error;
    const message = error instanceof CrmError ? error.message : "Unexpected error";
    await upsertSync(db, hospitalId, { pushStatus: "failed", pushMessage: message, pushAttempts: (held?.pushAttempts ?? 0) + 1, ...(actorId ? { updatedBy: actorId } : {}) }, now);
    return { ok: false, message: `${message}. It will be tried again.` };
  }
}

const MAX_PUSH_ATTEMPTS = 5;

/** The daily run: retries failed sends, copies CRM booking contacts, and notes where the two disagree. */
export async function runCrmCheck(db: Db, crm: CrmClient, now = new Date()): Promise<{ retried: number; checked: number; mismatched: number }> {
  const failed = await db.select({ hospitalId: hospitalCrmSync.hospitalId }).from(hospitalCrmSync).where(and(eq(hospitalCrmSync.pushStatus, "failed"), lt(hospitalCrmSync.pushAttempts, MAX_PUSH_ATTEMPTS))).limit(20);
  for (const row of failed) await sendHospitalToCrm(db, crm, row.hospitalId, null, now).catch(() => undefined);

  const records = new Map((await crm.allHospitals()).map((r) => [r.id, r]));
  const linked = await db.select({ id: hospitals.id, name: hospitals.name, city: hospitals.city, crmHospitalId: hospitals.crmHospitalId }).from(hospitals).where(isNotNull(hospitals.crmHospitalId));
  const agreements = linked.length
    ? await db.select({ hospitalId: providerAgreements.hospitalId, status: providerAgreements.status, tierCode: providerAgreements.tierCode }).from(providerAgreements).where(inArray(providerAgreements.hospitalId, linked.map((h) => h.id)))
    : [];

  let mismatched = 0;
  for (const hospital of linked) {
    const record = records.get(hospital.crmHospitalId!);
    const problems: string[] = [];
    if (!record) problems.push("Not found among the CRM's active hospitals");
    else {
      if (words(record.name).join(" ") !== words(hospital.name).join(" ")) problems.push(`Name in the CRM: ${record.name}`);
      if (record.city && cityKey(record.city) !== cityKey(hospital.city)) problems.push(`City in the CRM: ${record.city}`);
    }
    const state = agreementState(currentAgreement(agreements.filter((a) => a.hospitalId === hospital.id)));
    if (state === "ended" || state === "expired") problems.push("Agreement has ended on the website: check the CRM payout rules");
    if (problems.length) mismatched++;
    await upsertSync(db, hospital.id, {
      crmName: record?.name ?? null,
      crmCity: record?.city ?? null,
      crmContactPerson: record?.contactPerson ?? null,
      crmContactPhone: record?.contactPhone ?? null,
      crmContactEmail: record?.contactEmail ?? null,
      mismatch: problems.join(". ") || null,
      checkedAt: now,
    }, now);
  }
  return { retried: failed.length, checked: linked.length, mismatched };
}
