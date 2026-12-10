/**
 * Approved hospitals, price ranges, local partners and reply templates.
 * The existing `hospitals` table is only read.
 */
import { and, asc, eq, inArray, isNotNull, like, or } from "drizzle-orm";
import { z } from "zod";

import { mtPartners, mtPriceRanges, mtReplyTemplates } from "@/db/mt-schema";
import { hospitals } from "@/db/schema";
import { AppError } from "@/lib/errors/app-error";
import { isInternationalNetworkHospital } from "@/lib/network-contact";
import { canonicalCity, MT_COUNTRY_IDS, MT_NEED_IDS, MT_RESTRICTED_TREATMENTS, MT_TREATMENT_IDS, normaliseMtPhone } from "@/lib/medical-tourism/options";
import type { LocalPartner } from "@/lib/medical-tourism/partners";

import type { MtDb } from "./db";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const today = (now: Date) => now.toISOString().slice(0, 10);
const optionalPhone = z.string().max(30).optional().transform((value, ctx) => {
  if (!value?.trim()) return undefined;
  const phone = normaliseMtPhone(value);
  if (!phone) {
    ctx.addIssue({ code: "custom", message: "Use an international number with country code" });
    return z.NEVER;
  }
  return phone;
});
const optionalEmail = z.union([z.literal(""), z.email()]).optional().transform((value) => value || undefined);

const invalid = (message: string) => new AppError("VALIDATION_ERROR", message, message, 400);

export function isTestRecord(name: string): boolean {
  return /\b(test|demo|dummy)\b/i.test(name);
}

// ── Hospital profiles ─────────────────────────────────────────────────────────

// Listing needs no hospital consent and no desk contact (owner's decision, 1-2 December 2026,
// replacing the user stories' rule). A desk phone or email is optional and shown when entered;
// otherwise the card links to the EasyHeals hospital page and enquiries go through EasyHeals.
export const profileSchema = z.object({
  hospitalId: z.string().min(1).max(64),
  ready: z.boolean(),
  deskPhone: optionalPhone,
  deskEmail: optionalEmail,
  languages: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  services: z.array(z.enum(MT_NEED_IDS)).default([]),
  accreditations: z
    .array(z.object({ type: z.enum(["NABH", "JCI"]), number: z.string().trim().max(60).optional(), validUntil: date, verifiedOn: date }))
    .max(2)
    .default([]),
});

export async function saveProfile(db: MtDb, input: z.infer<typeof profileSchema>, userId: string) {
  const [hospital] = await db.select({ name: hospitals.name }).from(hospitals).where(eq(hospitals.id, input.hospitalId)).limit(1);
  if (!hospital) throw new AppError("DB_NOT_FOUND", "Hospital not found", "Hospital not found", 404);
  if (input.ready && isTestRecord(hospital.name)) throw invalid("Test records cannot be listed");
  // Medical Tourism shows network hospitals only (owner's decision, 9 December 2026)
  if (input.ready) {
    const [network] = await db.select({ id: hospitals.id }).from(hospitals).where(and(eq(hospitals.id, input.hospitalId), isInternationalNetworkHospital)).limit(1);
    if (!network) throw invalid("Only EasyHeals network hospitals can be listed for international patients");
  }

  // the international fields live on the hospital record itself (action register E1)
  await db.update(hospitals).set({
    intlListed: input.ready,
    intlDeskPhone: input.deskPhone ?? null,
    intlDeskEmail: input.deskEmail ?? null,
    intlLanguages: input.languages,
    intlServices: input.services,
    intlAccreditations: input.accreditations,
    intlUpdatedBy: userId,
    intlUpdatedAt: new Date(),
  }).where(eq(hospitals.id, input.hospitalId));
}

type HospitalRecord = typeof hospitals.$inferSelect;

/** The international profile held on a hospital record, in the shape the admin screens expect. */
function profileOf(h: HospitalRecord) {
  return {
    hospitalId: h.id,
    ready: h.intlListed,
    consentBy: null as string | null, // no hospital consent is needed any more (owner's decision, 1–2 December 2026)
    consentOn: null as string | null,
    deskPhone: h.intlDeskPhone,
    deskEmail: h.intlDeskEmail,
    languages: h.intlLanguages ?? [],
    services: h.intlServices ?? [],
    accreditations: h.intlAccreditations ?? [],
    updatedByUserId: h.intlUpdatedBy,
    updatedAt: h.intlUpdatedAt,
  };
}

/** A hospital has a profile once it has been listed or edited. */
const hasProfile = (h: HospitalRecord) => h.intlListed || h.intlUpdatedAt !== null;

/** Admin search: hospitals by name with their international profile, if any. */
export async function searchHospitals(db: MtDb, query: string) {
  const rows = await db
    .select()
    .from(hospitals)
    .where(like(hospitals.name, `%${query.trim()}%`))
    .orderBy(asc(hospitals.name))
    .limit(30);
  return rows.map((h) => ({ id: h.id, name: h.name, city: h.city, isActive: h.isActive, profile: hasProfile(h) ? profileOf(h) : null }));
}

/**
 * Every hospital with a profile, marked with whether patients can see it now.
 * Includes unlisted ones, so that editing a hospital never starts from a blank form.
 */
export async function listProfiles(db: MtDb, now = new Date()) {
  const [rows, shown] = await Promise.all([
    db.select().from(hospitals).where(or(eq(hospitals.intlListed, true), isNotNull(hospitals.intlUpdatedAt))),
    listPublicHospitals(db, now),
  ]);
  const visible = new Set(shown.map((hospital) => hospital.id));
  return rows.map((h) => ({ ...profileOf(h), shown: visible.has(h.id) }));
}

export type PublicHospital = {
  id: string;
  slug: string;
  name: string;
  city: string;
  accreditations: { type: string; verifiedYear: string }[];
  languages: string[];
  services: string[];
  /** only when the admin entered them */
  deskPhone: string | null;
  deskEmail: string | null;
};

/**
 * Hospitals that may be shown to international patients: marked ready, active,
 * private, in the EasyHeals network and not a test record, in any city.
 */
export async function listPublicHospitals(db: MtDb, now = new Date()): Promise<PublicHospital[]> {
  const rows = await db
    .select()
    .from(hospitals)
    .where(and(eq(hospitals.intlListed, true), eq(hospitals.isActive, true), eq(hospitals.isPrivate, true), isInternationalNetworkHospital))
    .orderBy(asc(hospitals.name))
    .limit(100);

  return rows.flatMap((row) => {
    const profile = profileOf(row);
    if (isTestRecord(row.name)) return [];
    return [{
      id: row.id,
      slug: row.slug,
      name: row.name,
      city: canonicalCity(row.city),
      // an expired accreditation is never shown
      accreditations: profile.accreditations
        .filter((item) => item.validUntil >= today(now))
        .map((item) => ({ type: item.type, verifiedYear: item.verifiedOn.slice(0, 4) })),
      languages: profile.languages,
      services: profile.services,
      deskPhone: profile.deskPhone,
      deskEmail: profile.deskEmail,
    }];
  });
}

// ── Price ranges ──────────────────────────────────────────────────────────────

export const priceSchema = z
  .object({
    hospitalId: z.string().min(1).max(64),
    treatmentId: z.enum(MT_TREATMENT_IDS),
    minAmount: z.number().int().positive(),
    maxAmount: z.number().int().positive(),
    currency: z.enum(["INR", "USD"]).default("INR"),
    inclusions: z.string().trim().min(1).max(500),
    exclusions: z.string().trim().min(1).max(500),
    approvedBy: z.string().trim().min(1).max(120),
    approvedOn: date,
    validUntil: date,
  })
  .refine((p) => p.maxAmount >= p.minAmount, { path: ["maxAmount"], message: "Maximum must not be below minimum" })
  .refine((p) => !MT_RESTRICTED_TREATMENTS.includes(p.treatmentId) && p.treatmentId !== "not-sure" && p.treatmentId !== "other", {
    path: ["treatmentId"], message: "No price range may be shown for this treatment",
  });

export async function savePrice(db: MtDb, input: z.infer<typeof priceSchema>, userId: string, now = new Date()) {
  if (input.validUntil < today(now)) throw invalid("The range has already expired");
  const values = { ...input, updatedByUserId: userId, updatedAt: now };
  await db.insert(mtPriceRanges).values(values)
    .onConflictDoUpdate({ target: [mtPriceRanges.hospitalId, mtPriceRanges.treatmentId], set: values });
}

export async function listPrices(db: MtDb) {
  return db
    .select({ price: mtPriceRanges, hospitalName: hospitals.name })
    .from(mtPriceRanges)
    .innerJoin(hospitals, eq(hospitals.id, mtPriceRanges.hospitalId))
    .orderBy(asc(hospitals.name))
    .limit(200);
}

export async function deletePrice(db: MtDb, id: string) {
  await db.delete(mtPriceRanges).where(eq(mtPriceRanges.id, id));
}

export type PublicPrice = {
  hospitalName: string; city: string; minAmount: number; maxAmount: number; currency: string;
  inclusions: string; exclusions: string; approvedOn: string; validUntil: string;
};

/** Unexpired ranges from listed hospitals only. Ordered by name, never by price or fee. */
export async function listPublicPrices(db: MtDb, treatmentId: string, now = new Date()): Promise<PublicPrice[]> {
  if (MT_RESTRICTED_TREATMENTS.includes(treatmentId)) return [];
  const listed = await listPublicHospitals(db, now);
  if (listed.length === 0) return [];
  const rows = await db
    .select()
    .from(mtPriceRanges)
    .where(and(eq(mtPriceRanges.treatmentId, treatmentId), inArray(mtPriceRanges.hospitalId, listed.map((h) => h.id))));
  const byId = new Map(rows.map((row) => [row.hospitalId, row]));

  return listed.flatMap((hospital) => {
    const row = byId.get(hospital.id);
    if (!row || row.validUntil < today(now)) return [];
    const { minAmount, maxAmount, currency, inclusions, exclusions, approvedOn, validUntil } = row;
    return [{ hospitalName: hospital.name, city: hospital.city, minAmount, maxAmount, currency, inclusions, exclusions, approvedOn, validUntil }];
  });
}

// ── Local partners ────────────────────────────────────────────────────────────

export const partnerSchema = z
  .object({
    id: z.string().max(64).optional(),
    countryId: z.enum(MT_COUNTRY_IDS).exclude(["other"]),
    name: z.string().trim().min(1).max(160),
    city: z.string().trim().min(1).max(80),
    languages: z.string().trim().min(1).max(160),
    phone: optionalPhone.pipe(z.string({ message: "Phone is required" })),
    whatsapp: optionalPhone,
    email: optionalEmail,
    authorisedOn: date,
    consentOn: date,
    active: z.boolean().default(true),
  });

export async function savePartner(db: MtDb, input: z.infer<typeof partnerSchema>, userId: string) {
  const { id, ...fields } = input;
  const values = { ...fields, whatsapp: fields.whatsapp ?? null, email: fields.email ?? null, updatedByUserId: userId, updatedAt: new Date() };
  if (id) {
    await db.update(mtPartners).set(values).where(eq(mtPartners.id, id));
    return id;
  }
  const newId = crypto.randomUUID();
  await db.insert(mtPartners).values({ id: newId, ...values });
  return newId;
}

export async function listPartners(db: MtDb) {
  return db.select().from(mtPartners).orderBy(asc(mtPartners.countryId), asc(mtPartners.name)).limit(200);
}

export async function listPublicPartners(db: MtDb): Promise<LocalPartner[]> {
  const rows = await db.select().from(mtPartners).where(eq(mtPartners.active, true)).orderBy(asc(mtPartners.name)).limit(100);
  return rows.map((row) => ({
    id: row.id, countryId: row.countryId, name: row.name, city: row.city, languages: row.languages,
    phone: row.phone, whatsapp: row.whatsapp ?? undefined, email: row.email ?? undefined,
  }));
}

// ── Reply templates ───────────────────────────────────────────────────────────

const DEFAULT_TEMPLATES = [
  { key: "first-reply", title: "First reply", body: "Hello {name}, this is EasyHeals about your enquiry {ref}. Which time suits you to talk? The first enquiry is free. Please do not send money to any personal account." },
  { key: "documents", title: "Records needed", body: "Hello {name}, for enquiry {ref} the hospital needs your recent medical reports. We will tell you how to share them safely. Please do not post them in a group chat." },
  { key: "plan", title: "Hospital options", body: "Hello {name}, we have information for enquiry {ref}. Any price is the hospital’s indicative range, not a quote. The exact cost is given after the doctor’s consultation." },
  { key: "visa", title: "Visa checklist", body: "Hello {name}, please check the visa rules for your passport on the official Indian visa portal: https://indianvisaonline.gov.in/evisa/ . Check each companion separately." },
  { key: "follow-up", title: "Follow-up", body: "Hello {name}, we are following up on enquiry {ref}. Reply here if you still want help." },
];

export const templateSchema = z.object({
  key: z.enum(DEFAULT_TEMPLATES.map((t) => t.key) as [string, ...string[]]),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(1500),
});

export async function listTemplates(db: MtDb) {
  const saved = new Map((await db.select().from(mtReplyTemplates)).map((row) => [row.key, row]));
  return DEFAULT_TEMPLATES.map((template) => {
    const row = saved.get(template.key);
    return row ? { key: row.key, title: row.title, body: row.body } : template;
  });
}

export async function saveTemplate(db: MtDb, input: z.infer<typeof templateSchema>, userId: string) {
  const values = { ...input, updatedByUserId: userId, updatedAt: new Date() };
  await db.insert(mtReplyTemplates).values(values).onConflictDoUpdate({ target: mtReplyTemplates.key, set: values });
}
