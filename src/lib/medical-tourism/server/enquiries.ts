import { randomBytes } from "node:crypto";

import { and, asc, count, desc, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { z } from "zod";

import { mtCrmDeliveries, mtEnquiries, mtEnquiryEvents } from "@/db/mt-schema";
import { findCountry } from "@/lib/countries";
import { AppError } from "@/lib/errors/app-error";
import { contextToLine, enquiryContextSchema } from "@/lib/enquiry-context";
import { MT_LANGUAGES } from "@/lib/medical-tourism/languages";
import { visaDetailsSchema } from "@/lib/medical-tourism/visa-request";
import {
  MT_CHANNELS, MT_CONSENT_VERSION, MT_COUNTRY_IDS, MT_ESCALATE_HOURS, MT_NEED_IDS, MT_REPLY_HOURS,
  MT_RESTRICTED_TREATMENTS, MT_STATUSES, MT_TREATMENT_IDS, normaliseMtPhone,
} from "@/lib/medical-tourism/options";
import { decryptPhone as decrypt, encryptPhone as encrypt, hashPhone } from "@/lib/security/encryption";

import type { MtDb } from "./db";
import { listPublicHospitals } from "./directory";

const HOUR = 60 * 60 * 1000;
/** Limits that stop floods and repeated submissions. */
const MAX_PER_IP_PER_HOUR = 5;
const MAX_PER_PHONE_PER_DAY = 3;
const REPEAT_WINDOW_MS = 10 * 60 * 1000;

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || undefined);

export const enquirySchema = z
  .object({
    // the six countries with their own pages, "other", or any country by its two-letter code (e.g. "GH")
    country: z.union([z.enum(MT_COUNTRY_IDS), z.string().regex(/^[A-Za-z]{2}$/).transform((code) => code.toUpperCase()).refine((code) => Boolean(findCountry(code)))]),
    treatment: z.enum(MT_TREATMENT_IDS),
    phone: z.string().max(30).transform((value, ctx) => {
      const phone = normaliseMtPhone(value);
      if (!phone) {
        ctx.addIssue({ code: "custom", message: "Enter an international number with country code" });
        return z.NEVER;
      }
      return phone;
    }),
    name: z.string().trim().min(1).max(120),
    /** free-text detail from the patient (optional) */
    message: z.string().trim().max(1000).optional().transform((value) => value || undefined),
    channel: z.enum(MT_CHANNELS),
    email: z.union([z.literal(""), z.email().max(200)]).optional().transform((value) => value || undefined),
    preferredTime: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]).optional().transform((value) => value || undefined),
    timeZone: optionalText(64),
    needs: z.array(z.enum(MT_NEED_IDS)).max(MT_NEED_IDS.length).default([]),
    consent: z.literal(true),
    /** proof that the number's WhatsApp code was confirmed (checked by the enquiry route) */
    verifyToken: z.string().max(200).optional(),
    /** the patient chose to continue without a WhatsApp code (no WhatsApp on the number, or no code arrived) */
    unverified: z.boolean().optional(),
    /** files uploaded for this number, claimed by the enquiry */
    fileIds: z.array(z.string().max(64)).max(8).default([]),
    /** a hospital card the enquiry was made from; checked against the listed hospitals */
    hospitalId: z.string().trim().max(64).optional().transform((value) => value || undefined),
    language: z.enum(MT_LANGUAGES.map((language) => language.code) as [string, ...string[]]).default("en"),
    utmSource: optionalText(80),
    utmMedium: optionalText(80),
    utmCampaign: optionalText(120),
    utmContent: optionalText(120),
    landingPath: optionalText(200),
    referrerHost: optionalText(120),
    /** what the enquiry needs, the page it came from and the ad click ids; kept as an event, read when the lead is sent */
    context: enquiryContextSchema.optional(),
    /** a request for the free visa invitation letter: passport details of the patient and attendants (stored encrypted) */
    visa: visaDetailsSchema.optional(),
    /** hidden field that people never see; filled only by automated form fillers */
    website: z.string().max(200).optional(),
  })
  .refine((data) => data.channel !== "email" || data.email, { path: ["email"], message: "Email is required for email replies" });

export type EnquiryInput = z.infer<typeof enquirySchema>;

function newReference(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alike characters
  return `EHMT-${Array.from(randomBytes(8), (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

/** `id` is present only for a newly stored enquiry. */
export type CreateResult = { ref: string; created: boolean; id?: string };

export async function createEnquiry(
  db: MtDb,
  input: EnquiryInput,
  ipHash: string,
  now = new Date(),
  options: { queueForCrm?: boolean; phoneVerified?: boolean } = {},
): Promise<CreateResult> {
  // A filled hidden field suggests an automated filler. It is still stored, because a
  // browser can fill it for a real patient, but held back from the CRM until checked.
  const suspected = Boolean(input.website);

  const phoneHash = hashPhone(input.phone);

  // The name and city come from our own list, never from the browser. A hospital that is
  // no longer listed is ignored: the enquiry itself must still be kept.
  const hospital = input.hospitalId
    ? (await listPublicHospitals(db, now).catch(() => [])).find((item) => item.id === input.hospitalId)
    : undefined;

  // a double submission: same person, number, treatment and hospital. Family members are kept.
  const recent = await db
    .select({ ref: mtEnquiries.ref, nameEnc: mtEnquiries.nameEnc, hospitalId: mtEnquiries.hospitalId })
    .from(mtEnquiries)
    .where(and(
      eq(mtEnquiries.phoneHash, phoneHash),
      eq(mtEnquiries.treatment, input.treatment),
      gte(mtEnquiries.createdAt, new Date(now.getTime() - REPEAT_WINDOW_MS)),
    ));
  const repeat = recent.find((row) =>
    decrypt(row.nameEnc).toLowerCase() === input.name.toLowerCase() && (row.hospitalId ?? null) === (hospital?.id ?? null));
  if (repeat) return { ref: repeat.ref, created: false };

  const [fromIp] = await db
    .select({ n: count() })
    .from(mtEnquiries)
    .where(and(eq(mtEnquiries.ipHash, ipHash), gte(mtEnquiries.createdAt, new Date(now.getTime() - HOUR))));
  const [fromPhone] = await db
    .select({ n: count() })
    .from(mtEnquiries)
    .where(and(eq(mtEnquiries.phoneHash, phoneHash), gte(mtEnquiries.createdAt, new Date(now.getTime() - 24 * HOUR))));
  if (fromIp.n >= MAX_PER_IP_PER_HOUR || fromPhone.n >= MAX_PER_PHONE_PER_DAY) {
    throw new AppError("RATE_LEAD_FLOOD", "Enquiry limit reached", "Too many enquiries. Please try again later.", 429);
  }

  const id = crypto.randomUUID();
  const ref = newReference();
  // queued first: if saving the enquiry fails, the spare queue row is never picked up
  if (options.queueForCrm) {
    await db.insert(mtCrmDeliveries)
      .values({ enquiryId: id, state: suspected ? "held" : "pending", nextAttemptAt: now, createdAt: now, updatedAt: now });
  }
  await db.insert(mtEnquiries).values({
    id,
    ref,
    nameEnc: encrypt(input.name),
    phoneEnc: encrypt(input.phone),
    phoneHash,
    emailEnc: input.email ? encrypt(input.email) : null,
    messageEnc: input.message ? encrypt(input.message) : null,
    country: input.country,
    treatment: input.treatment,
    channel: input.channel,
    preferredTime: input.preferredTime ?? null,
    timeZone: input.timeZone ?? null,
    needs: input.needs,
    restricted: MT_RESTRICTED_TREATMENTS.includes(input.treatment),
    hospitalId: hospital?.id ?? null,
    hospitalName: hospital?.name ?? null,
    hospitalCity: hospital?.city ?? null,
    language: input.language,
    // clock hours: weekends and holidays count
    replyDueAt: new Date(now.getTime() + MT_REPLY_HOURS * HOUR),
    utmSource: input.utmSource ?? null,
    utmMedium: input.utmMedium ?? null,
    utmCampaign: input.utmCampaign ?? null,
    utmContent: input.utmContent ?? null,
    landingPath: input.landingPath ?? null,
    referrerHost: input.referrerHost ?? null,
    ipHash,
    consentVersion: MT_CONSENT_VERSION,
    consentAt: now,
    phoneVerified: options.phoneVerified ?? false,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(mtEnquiryEvents)
    .values({ enquiryId: id, type: "created", detail: suspected ? "possible automated entry" : null, createdAt: now });
  if (input.context) {
    // best effort: the enquiry itself must never fail because its extra detail could not be saved
    await db.insert(mtEnquiryEvents).values({ enquiryId: id, type: "context", detail: contextToLine(input.context), createdAt: now }).catch(() => undefined);
  }
  if (input.visa) {
    // passport numbers are personal: only the encrypted note column holds them
    await db.insert(mtEnquiryEvents).values({
      enquiryId: id, type: "visa",
      detail: `Visa letter requested for ${1 + input.visa.attendants.length} ${input.visa.attendants.length ? "people" : "person"}`,
      noteEnc: encrypt(JSON.stringify(input.visa)), createdAt: now,
    });
  }
  return { ref, created: true, id };
}

export type SlaState = "replied" | "overdue" | "due_soon" | "on_time" | "not_required";

export function slaState(
  enquiry: { createdAt: Date; replyDueAt: Date; firstRepliedAt: Date | null; status: string },
  now = new Date(),
): SlaState {
  if (enquiry.firstRepliedAt) return "replied";
  if (enquiry.status === "spam" || enquiry.status === "closed") return "not_required";
  if (now >= enquiry.replyDueAt) return "overdue";
  return now.getTime() - enquiry.createdAt.getTime() >= MT_ESCALATE_HOURS * HOUR ? "due_soon" : "on_time";
}

export const listSchema = z.object({
  status: z.enum(MT_STATUSES).optional(),
  waiting: z.enum(["1"]).optional(),
  offset: z.coerce.number().int().min(0).default(0),
});

const PAGE_SIZE = 100;

/** List without any contact details. Waiting enquiries are ordered by deadline. */
export async function listEnquiries(db: MtDb, filters: z.infer<typeof listSchema>, now = new Date()) {
  const rows = await db
    .select({
      id: mtEnquiries.id, ref: mtEnquiries.ref, country: mtEnquiries.country, treatment: mtEnquiries.treatment,
      channel: mtEnquiries.channel, language: mtEnquiries.language, status: mtEnquiries.status,
      restricted: mtEnquiries.restricted, hospitalName: mtEnquiries.hospitalName,
      assignedUserId: mtEnquiries.assignedUserId, createdAt: mtEnquiries.createdAt,
      replyDueAt: mtEnquiries.replyDueAt, firstRepliedAt: mtEnquiries.firstRepliedAt,
      utmSource: mtEnquiries.utmSource, utmCampaign: mtEnquiries.utmCampaign,
      crmState: mtCrmDeliveries.state, crmRef: mtCrmDeliveries.crmRef, crmMissing: mtCrmDeliveries.crmMissing,
      crmQueuedAt: mtCrmDeliveries.createdAt,
    })
    .from(mtEnquiries)
    .leftJoin(mtCrmDeliveries, eq(mtCrmDeliveries.enquiryId, mtEnquiries.id))
    .where(and(
      filters.status ? eq(mtEnquiries.status, filters.status) : undefined,
      filters.waiting ? and(isNull(mtEnquiries.firstRepliedAt), ne(mtEnquiries.status, "spam"), ne(mtEnquiries.status, "closed")) : undefined,
    ))
    .orderBy(filters.waiting ? asc(mtEnquiries.replyDueAt) : desc(mtEnquiries.createdAt))
    .limit(PAGE_SIZE + 1)
    .offset(filters.offset);

  return {
    data: rows.slice(0, PAGE_SIZE).map((row) => ({ ...row, sla: slaState(row, now) })),
    hasMore: rows.length > PAGE_SIZE,
  };
}

/** Counts for the top of the coordinator screen and the basic funnel report. */
export async function enquirySummary(db: MtDb, now = new Date()) {
  const open = and(isNull(mtEnquiries.firstRepliedAt), ne(mtEnquiries.status, "spam"), ne(mtEnquiries.status, "closed"));
  const [waiting] = await db.select({ n: count() }).from(mtEnquiries).where(open);
  const [overdue] = await db.select({ n: count() }).from(mtEnquiries).where(and(open, lte(mtEnquiries.replyDueAt, now)));
  const group = async (column: typeof mtEnquiries.status | typeof mtEnquiries.country | typeof mtEnquiries.treatment | typeof mtEnquiries.utmSource) =>
    (await db.select({ key: column, n: count() }).from(mtEnquiries).groupBy(column).orderBy(desc(count())))
      .map((row) => ({ key: row.key ?? "direct", n: row.n }));

  return {
    waiting: waiting.n,
    overdue: overdue.n,
    byStatus: await group(mtEnquiries.status),
    byCountry: await group(mtEnquiries.country),
    byTreatment: await group(mtEnquiries.treatment),
    bySource: await group(mtEnquiries.utmSource),
  };
}

async function findEnquiry(db: MtDb, id: string) {
  const [row] = await db.select().from(mtEnquiries).where(eq(mtEnquiries.id, id)).limit(1);
  if (!row) throw new AppError("DB_NOT_FOUND", "Enquiry not found", "Enquiry not found", 404);
  return row;
}

/** Full record with contact details. The caller must record who viewed it. */
export async function getEnquiry(db: MtDb, id: string, now = new Date()) {
  const row = await findEnquiry(db, id);
  const events = await db.select().from(mtEnquiryEvents).where(eq(mtEnquiryEvents.enquiryId, id)).orderBy(asc(mtEnquiryEvents.createdAt));
  // the hashes are internal and never returned
  const { nameEnc, phoneEnc, emailEnc, phoneHash, ipHash, ...rest } = row;
  void phoneHash;
  void ipHash;
  const [crm] = await db.select().from(mtCrmDeliveries).where(eq(mtCrmDeliveries.enquiryId, id)).limit(1);

  return {
    ...rest,
    name: decrypt(nameEnc),
    phone: decrypt(phoneEnc),
    email: emailEnc ? decrypt(emailEnc) : null,
    sla: slaState(row, now),
    crm: crm ?? null,
    events: events.map(({ noteEnc, ...event }) => ({ ...event, note: noteEnc ? decrypt(noteEnc) : null })),
  };
}

export const updateSchema = z.object({
  status: z.enum(MT_STATUSES).optional(),
  assignToMe: z.boolean().optional(),
  /** a person has replied to the patient; automatic messages must not set this */
  markReplied: z.boolean().optional(),
  note: z.string().trim().max(2000).optional(),
});

export async function updateEnquiry(db: MtDb, id: string, update: z.infer<typeof updateSchema>, userId: string, now = new Date()) {
  const current = await findEnquiry(db, id);
  const events: { type: string; detail?: string; noteEnc?: string }[] = [];
  const changes: Partial<typeof mtEnquiries.$inferInsert> = {};

  if (update.assignToMe && current.assignedUserId !== userId) {
    changes.assignedUserId = userId;
    events.push({ type: "assigned" });
  }
  if (update.markReplied && !current.firstRepliedAt) {
    changes.firstRepliedAt = now;
    if (current.status === "new" && !update.status) changes.status = "contacted";
    events.push({ type: "replied" });
  }
  if (update.status && update.status !== current.status) {
    changes.status = update.status;
    events.push({ type: "status", detail: `${current.status} → ${update.status}` });
  }
  if (update.note) events.push({ type: "note", noteEnc: encrypt(update.note) });

  if (events.length === 0) return { changed: false };

  await db.update(mtEnquiries).set({ ...changes, updatedAt: now }).where(eq(mtEnquiries.id, id));
  await db.insert(mtEnquiryEvents).values(events.map((event) => ({ ...event, enquiryId: id, actorUserId: userId, createdAt: now })));
  return { changed: true };
}
