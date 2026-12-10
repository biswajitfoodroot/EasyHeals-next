/**
 * One contact rule for network hospitals (action register C1–C6).
 *
 * A hospital in the EasyHeals network is reached through EasyHeals, not directly:
 *   - the hospital's own phone and email are replaced by EasyHeals' team contact
 *     before the data goes to the browser or to search engines;
 *   - a doctor who works at a network hospital shows no phone or email at all
 *     (patients use the enquiry button, which creates a lead for the team).
 *
 * Network = an accepted agreement with a tier, in scope for patients in India (lib/network-scope.ts).
 * Medical tourism has its own list: the same agreement, in scope for international patients.
 * Everything here works on plain objects, so each screen applies the rule the same way.
 */
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { doctorHospitalAffiliations, providerAgreements } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { domesticScope, internationalScope } from "@/lib/network-scope";

type Db = typeof AppDb;

const teamDigits = (process.env.MT_WHATSAPP_NUMBER ?? "919175576299").replace(/\D/g, "");

/** "+91 91755 76299" for Indian numbers, "+<digits>" otherwise. */
function display(digits: string): string {
  return digits.startsWith("91") && digits.length === 12 ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`;
}

/** The contact shown for every network hospital. */
export const EASYHEALS_CONTACT = {
  phone: `+${teamDigits}`,
  phoneDisplay: display(teamDigits),
  email: "marketing@easyheals.com",
} as const;

// `hospitals.id` / `doctors.id` are written literally so the subqueries correlate with the outer table.
export const isNetworkHospital = sql`EXISTS (SELECT 1 FROM provider_agreements WHERE hospital_id = hospitals.id AND status = 'accepted' AND tier_code IS NOT NULL AND ${domesticScope("hospitals.id")})`;
export const isInternationalNetworkHospital = sql`EXISTS (SELECT 1 FROM provider_agreements WHERE hospital_id = hospitals.id AND status = 'accepted' AND tier_code IS NOT NULL AND ${internationalScope("hospitals.id")})`;
export const isDoctorAtNetworkHospital = sql`EXISTS (SELECT 1 FROM doctor_hospital_affiliations a JOIN provider_agreements p ON p.hospital_id = a.hospital_id WHERE a.doctor_id = doctors.id AND a.is_active = 1 AND a.affiliation_status = 'active' AND p.status = 'accepted' AND p.tier_code IS NOT NULL AND ${domesticScope("a.hospital_id")})`;

type HasContact = { phone?: string | null; email?: string | null };

// Other places a hospital record keeps its own people and addresses; cleared for network hospitals.
const OWN_CONTACT_FIELDS = { phones: [], emailIds: [], contactPerson: null, contactPhone: null, contactEmail: null } as const;

/**
 * A hospital's contact for display: EasyHeals' if it is in the network, its own otherwise.
 * For a network hospital every one of its own phones, emails and contact people is removed,
 * so none of them reaches the browser.
 */
export function hospitalContact<T extends HasContact>(hospital: T, isNetwork: boolean): T {
  if (!isNetwork) return hospital;
  const cleared: Record<string, unknown> = {};
  for (const [key, empty] of Object.entries(OWN_CONTACT_FIELDS)) {
    if (key in hospital) cleared[key] = empty;
  }
  return { ...hospital, ...cleared, phone: EASYHEALS_CONTACT.phone, email: EASYHEALS_CONTACT.email };
}

/** A doctor's contact for display: none when they work at a network hospital. */
export function doctorContact<T extends HasContact>(doctor: T, atNetworkHospital: boolean): T {
  if (!atNetworkHospital) return doctor;
  const cleared: Record<string, unknown> = {};
  for (const key of ["contactPhone", "contactEmail"]) if (key in doctor) cleared[key] = null;
  return { ...doctor, ...cleared, phone: null, email: null };
}

/** Which of these hospital ids are in the network, for patients in India or (`international`) from abroad. */
export async function networkHospitalIds(db: Db, ids: string[], audience: "domestic" | "international" = "domestic"): Promise<Set<string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Set();
  const rows = await db
    .select({ id: providerAgreements.hospitalId })
    .from(providerAgreements)
    .where(and(inArray(providerAgreements.hospitalId, unique), eq(providerAgreements.status, "accepted"), isNotNull(providerAgreements.tierCode), audience === "domestic" ? domesticScope() : internationalScope()));
  return new Set(rows.map((row) => row.id).filter((id): id is string => !!id));
}

/** Which of these doctor ids work at a network hospital (an active affiliation). */
export async function networkDoctorIds(db: Db, ids: string[]): Promise<Set<string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Set();
  const rows = await db
    .select({ id: doctorHospitalAffiliations.doctorId })
    .from(doctorHospitalAffiliations)
    .innerJoin(providerAgreements, eq(providerAgreements.hospitalId, doctorHospitalAffiliations.hospitalId))
    .where(and(
      inArray(doctorHospitalAffiliations.doctorId, unique),
      eq(doctorHospitalAffiliations.isActive, true),
      eq(doctorHospitalAffiliations.affiliationStatus, "active"),
      eq(providerAgreements.status, "accepted"),
      isNotNull(providerAgreements.tierCode),
      domesticScope(),
    ));
  return new Set(rows.map((row) => row.id).filter((id): id is string => !!id));
}

type MarkLike = { id: string; type: "hospital" | "doctor" | string; networkTierCode?: string | null; inNetwork?: boolean };
const TIER_ORDER = ["premium", "partner", "basic"];

/**
 * Marks search results that are in the network: a hospital with an accepted agreement and a tier
 * (its tier is kept), a doctor who works at such a hospital. Drafts and expired agreements do not count.
 */
export async function markNetworkResults<T extends MarkLike>(db: Db, items: T[]): Promise<T[]> {
  const hospitalIds = [...new Set(items.filter((i) => i.type === "hospital").map((i) => i.id))];
  const [tiers, doctorSet] = await Promise.all([
    hospitalIds.length
      ? db
          .select({ hospitalId: providerAgreements.hospitalId, tierCode: providerAgreements.tierCode })
          .from(providerAgreements)
          .where(and(inArray(providerAgreements.hospitalId, hospitalIds), eq(providerAgreements.status, "accepted"), isNotNull(providerAgreements.tierCode), domesticScope()))
      : Promise.resolve([] as { hospitalId: string | null; tierCode: string | null }[]),
    networkDoctorIds(db, items.filter((i) => i.type === "doctor").map((i) => i.id)),
  ]);
  const best = new Map<string, string>();
  for (const row of tiers) {
    if (!row.hospitalId || !row.tierCode) continue;
    const held = best.get(row.hospitalId);
    if (!held || TIER_ORDER.indexOf(row.tierCode) < TIER_ORDER.indexOf(held)) best.set(row.hospitalId, row.tierCode);
  }
  return items.map((item) => {
    if (item.type === "hospital") return { ...item, networkTierCode: best.get(item.id) ?? null, inNetwork: best.has(item.id) };
    if (item.type === "doctor") return { ...item, inNetwork: doctorSet.has(item.id) };
    return item;
  });
}

/** Network results first; the order inside each group is unchanged. */
export function networkFirst<T extends { inNetwork?: boolean }>(items: T[]): T[] {
  return [...items.filter((item) => item.inNetwork), ...items.filter((item) => !item.inNetwork)];
}

type ResultLike = { id: string; type: "hospital" | "doctor" | string; phone?: string | null };

/** Search results: swap network hospitals' phones for EasyHeals', and drop network doctors' phones. */
export async function applyNetworkContactToResults<T extends ResultLike>(db: Db, items: T[]): Promise<T[]> {
  const [hospitalSet, doctorSet] = await Promise.all([
    networkHospitalIds(db, items.filter((i) => i.type === "hospital").map((i) => i.id)),
    networkDoctorIds(db, items.filter((i) => i.type === "doctor").map((i) => i.id)),
  ]);
  if (!hospitalSet.size && !doctorSet.size) return items;
  return items.map((item) => {
    if (item.type === "hospital" && hospitalSet.has(item.id)) return { ...item, phone: EASYHEALS_CONTACT.phone };
    if (item.type === "doctor" && doctorSet.has(item.id)) return { ...item, phone: null };
    return item;
  });
}

type DeskLike = { id: string; deskPhone: string | null; deskEmail: string | null };

/** Medical tourism cards: network hospitals show the EasyHeals desk instead of their own. */
export async function applyNetworkDeskContact<T extends DeskLike>(db: Db, items: T[]): Promise<T[]> {
  const network = await networkHospitalIds(db, items.map((item) => item.id), "international");
  if (!network.size) return items;
  return items.map((item) => (network.has(item.id) ? { ...item, deskPhone: EASYHEALS_CONTACT.phone, deskEmail: EASYHEALS_CONTACT.email } : item));
}
