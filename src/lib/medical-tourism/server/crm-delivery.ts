/**
 * Sends saved enquiries to the CRM and reads their progress back.
 *
 * An enquiry is saved on the website first and stays there. Its delivery row is
 * retried until the CRM holds the lead. Before each send the CRM is searched, so
 * a retry after an unclear failure does not create a second lead.
 */
import { and, asc, count, eq, gte, isNull, lt, lte, or } from "drizzle-orm";

import { findCountry } from "@/lib/countries";
import { contextToSource, NEED_LABEL, parseContextLine, type EnquiryContext } from "@/lib/enquiry-context";
import { mtCrmDeliveries, mtEnquiries, mtEnquiryEvents, mtEnquiryFiles } from "@/db/mt-schema";
import { getMtContent } from "@/lib/medical-tourism/content";
import { splitPhone } from "@/lib/medical-tourism/dial-codes";
import { findMtLanguage } from "@/lib/medical-tourism/languages";
import { canonicalCity } from "@/lib/medical-tourism/options";
import { visaDetailsSchema, type VisaDetails } from "@/lib/medical-tourism/visa-request";
import { decryptPhone as decrypt } from "@/lib/security/encryption";

import { CrmError, type CrmClient, type CrmHospital, type CrmLead } from "./crm-client";
import type { MtDb } from "./db";
import { deliverFiles } from "./enquiry-files";

const MINUTE = 60 * 1000;
const LOCK_MS = 2 * MINUTE;
/** slightly under the 5-minute schedule, so a retry is not skipped to the following run */
const QUICK_RETRY_MS = 4 * MINUTE;
const SLOW_RETRY_MS = 60 * MINUTE;
export const MT_CRM_ATTENTION_MS = 30 * MINUTE;
const SYNC_EVERY_MS = 14 * MINUTE;
const SYNC_FOR_DAYS = 180;
/** stop starting new work after this long, to finish inside the job's time limit */
const RUN_BUDGET_MS = 40_000;

export type CrmMatch = "new" | "requery" | "shared_phone";

type Enquiry = typeof mtEnquiries.$inferSelect;

const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");
const plainName = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

/** CRM numbers are stored with the country code apart, or sometimes inside the number. */
function samePhone(lead: CrmLead, phone: string): boolean {
  const target = digits(phone);
  const number = digits(lead.phone);
  return number === target || digits(lead.countryCode) + number.replace(/^0+/, "") === target;
}

const newestFirst = (a: CrmLead, b: CrmLead) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));

const GENERIC_WORDS = new Set(["hospital", "hospitals", "the", "and", "of", "pvt", "ltd", "private", "limited"]);
const nameWords = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((word) => word && !GENERIC_WORDS.has(word));
const cityKey = (value: string) => canonicalCity(value).toLowerCase();

/**
 * The CRM's own record of a hospital shown on the website, or null when there is not exactly one.
 * Names must be the same apart from words like "Hospital"; a different city rules a record out.
 * Never guesses: a wrong hospital on a lead is worse than none.
 */
export function matchCrmHospital(candidates: CrmHospital[], name: string, city: string | null): CrmHospital | null {
  const wanted = nameWords(name).join(" ");
  if (!wanted) return null;
  const same = candidates.filter((item) =>
    nameWords(item.name).join(" ") === wanted && (!item.city || !city || cityKey(item.city) === cityKey(city)));
  return same.length === 1 ? same[0] : null;
}

/** A failed look-up never holds the lead back: it is sent with the hospital named in its remark. */
async function findCrmHospital(crm: CrmClient, enquiry: Enquiry, typedName?: string): Promise<CrmHospital | null> {
  // a hospital typed on the visa letter form is matched the same careful way as a listed one
  const name = enquiry.hospitalName || typedName;
  if (!name) return null;
  const words = nameWords(name);
  const term = words.filter((word) => word.length >= 3).sort((a, b) => b.length - a.length)[0] ?? words[0];
  if (!term) return null;
  try {
    return matchCrmHospital(await crm.hospitals(term), name, enquiry.hospitalCity);
  } catch {
    return null;
  }
}

/**
 * The CRM lead's visa fields, filled from a visa letter request: the patient's passport, date of birth and
 * gender, the number of attendants and the Visa Info data (patient and attendants), exactly where staff look.
 */
export function visaFields(visa: VisaDetails | null, patient: { name: string; phone: string; email: string | null }, country: string | undefined) {
  if (!visa) return {};
  const person = (p: { givenName: string; surname: string; passportNo: string; dateOfBirth: string }) =>
    ({ givenName: p.givenName, surname: p.surname, passportNo: p.passportNo, dateOfBirth: p.dateOfBirth });
  return {
    ...(visa.patient.passportNo ? { passportNumber: visa.patient.passportNo } : {}),
    ...(visa.patient.dateOfBirth ? { dateOfBirth: visa.patient.dateOfBirth } : {}),
    ...(visa.patient.gender ? { gender: visa.patient.gender } : {}),
    numberOfAttendants: visa.attendants.length,
    ...(visa.travelDate ? { estimatedTravelDate: visa.travelDate } : {}),
    ...(visa.address ? { nativeAddress: visa.address } : {}),
    visaLetterData: {
      patient: {
        ...person(visa.patient), gender: visa.patient.gender, nationality: country ?? "", address: visa.address,
        contactNumber: patient.phone, email: patient.email ?? "",
      },
      attendants: visa.attendants.map((a) => ({ ...person(a), relationship: a.relationship, nationality: country ?? "" })),
    },
  };
}

export function buildCrmLead(
  enquiry: Enquiry,
  patient: { name: string; phone: string; email: string | null; message?: string | null },
  match: CrmMatch,
  previousRef: string | null,
  includeEmail: boolean,
  crmHospital: CrmHospital | null = null,
  context: EnquiryContext | null = null,
  visa: VisaDetails | null = null,
) {
  // coordinators work in English
  const content = getMtContent("en");
  const treatment = content.treatments.items.find((item) => item.id === enquiry.treatment)?.title
    ?? (enquiry.treatment === "other" ? content.treatments.other : content.treatments.notSure);
  // the six listed countries have their own names; any other country is stored as its two-letter code
  const country = content.countries.find((item) => item.id === enquiry.country)?.name ?? findCountry(enquiry.country)?.name;
  const channel = content.dialogs.contactStep.channels[enquiry.channel as keyof typeof content.dialogs.contactStep.channels];
  const needs = enquiry.needs.map((id) => content.services.items.find((item) => item.id === id)?.title ?? id);
  const callTime = enquiry.preferredTime ? `${enquiry.preferredTime} ${enquiry.timeZone ?? ""}`.trim() : undefined;
  const { countryCode, national } = splitPhone(patient.phone);

  // the label comes first because the CRM list shows only the start of a remark
  const notes = [
    match === "requery" ? `RE-QUERY of ${previousRef}` : match === "shared_phone" ? `Shares a phone with ${previousRef}` : null,
    enquiry.phoneVerified ? null : "NUMBER NOT VERIFIED (no WhatsApp code): confirm it on the first call",
    visa ? `VISA LETTER REQUEST (${1 + visa.attendants.length} ${visa.attendants.length ? "people" : "person"}${visa.hospitalName ? `, hospital: ${visa.hospitalName}` : ""}${visa.patient.passportNo ? "" : "; passport not given yet: ask on the first call"})` : null,
    `Website ${enquiry.ref}`,
    treatment,
    context?.need ? `Need: ${NEED_LABEL[context.need]}` : null,
    context?.doctorName ? `Doctor: ${context.doctorName}` : null,
    enquiry.hospitalName
      ? `Hospital: ${enquiry.hospitalName}${enquiry.hospitalCity ? `, ${enquiry.hospitalCity}` : ""}${crmHospital ? "" : " (not matched in CRM: please choose it)"}`
      : null,
    enquiry.restricted ? "Hospital-led: no price" : null,
    `Contact: ${channel ?? enquiry.channel}${callTime ? ` at ${callTime}` : ""}`,
    needs.length ? `Support: ${needs.join(", ")}` : null,
    patient.email && !includeEmail ? `Email (already on another lead): ${patient.email}` : null,
    // the patient's own words go last, so the labels above stay readable in the CRM list
    patient.message?.trim() ? `Patient note: ${patient.message.replace(/\s+/g, " ").trim().slice(0, 1000)}` : null,
  ].filter(Boolean).join(" | ");

  return {
    name: patient.name,
    phone: national,
    countryCode,
    ...(patient.email && includeEmail ? { email: patient.email } : {}),
    ...(country ? { country } : {}),
    medicalIssue: treatment,
    ...(crmHospital ? { hospitalId: crmHospital.id } : {}),
    ...(callTime ? { preferredCallTime: callTime } : {}),
    preferredLanguage: findMtLanguage(enquiry.language)?.name ?? enquiry.language,
    lang: enquiry.language,
    source: "website",
    status: visa ? "visa_letter_requested" : "new",
    notes,
    ...visaFields(visa, patient, country),
    utmParams: {
      web_ref: enquiry.ref,
      channel: "medical_tourism",
      phone_verified: enquiry.phoneVerified,
      // first, so what the enquiry row itself holds (below) wins where both have a value
      ...contextToSource(context),
      ...(enquiry.hospitalName ? { hospital: enquiry.hospitalName } : {}),
      ...(match === "requery" ? { requery: true, is_duplicate: true, previous_ref: previousRef } : {}),
      ...(match === "shared_phone" ? { shared_phone_with: previousRef } : {}),
      ...(enquiry.utmSource ? { utm_source: enquiry.utmSource } : {}),
      ...(enquiry.utmMedium ? { utm_medium: enquiry.utmMedium } : {}),
      ...(enquiry.utmCampaign ? { utm_campaign: enquiry.utmCampaign } : {}),
      ...(enquiry.utmContent ? { utm_content: enquiry.utmContent } : {}),
      ...(enquiry.landingPath ? { landing_path: enquiry.landingPath } : {}),
    },
  };
}

/** What the enquiry said about itself (need, doctor, page, ad click ids). A failed read never holds the lead back. */
async function loadContext(db: MtDb, enquiryId: string): Promise<EnquiryContext | null> {
  try {
    const [event] = await db.select({ detail: mtEnquiryEvents.detail }).from(mtEnquiryEvents)
      .where(and(eq(mtEnquiryEvents.enquiryId, enquiryId), eq(mtEnquiryEvents.type, "context"))).limit(1);
    return event?.detail ? parseContextLine(event.detail) : null;
  } catch {
    return null;
  }
}

/** The visa letter details, decrypted. Unlike the context, a read failure must stop the send: the lead would miss its passports. */
async function loadVisa(db: MtDb, enquiryId: string): Promise<VisaDetails | null> {
  const [event] = await db.select({ noteEnc: mtEnquiryEvents.noteEnc }).from(mtEnquiryEvents)
    .where(and(eq(mtEnquiryEvents.enquiryId, enquiryId), eq(mtEnquiryEvents.type, "visa"))).limit(1);
  if (!event?.noteEnc) return null;
  const parsed = visaDetailsSchema.safeParse(JSON.parse(decrypt(event.noteEnc)));
  if (!parsed.success) throw new CrmError("The visa letter details could not be read");
  return parsed.data;
}

async function send(db: MtDb, crm: CrmClient, enquiry: Enquiry) {
  const patient = {
    name: decrypt(enquiry.nameEnc),
    phone: decrypt(enquiry.phoneEnc),
    email: enquiry.emailEnc ? decrypt(enquiry.emailEnc) : null,
    message: enquiry.messageEnc ? decrypt(enquiry.messageEnc) : null,
  };
  const matches = await crm.search(splitPhone(patient.phone).national);

  const own = matches.find((lead) => lead.utmParams.web_ref === enquiry.ref);
  if (own) {
    const match: CrmMatch = own.utmParams.requery ? "requery" : own.utmParams.shared_phone_with ? "shared_phone" : "new";
    const previous = own.utmParams.previous_ref ?? own.utmParams.shared_phone_with;
    return { id: own.id, refId: own.refId, match, previousRef: typeof previous === "string" ? previous : null };
  }

  const sharing = matches.filter((lead) => samePhone(lead, patient.phone)).sort(newestFirst);
  const samePerson = sharing.find((lead) => plainName(lead.name) === plainName(patient.name));
  const previousRef = (samePerson ?? sharing[0])?.refId ?? null;
  const match: CrmMatch = samePerson ? "requery" : sharing.length ? "shared_phone" : "new";

  const context = await loadContext(db, enquiry.id);
  const visa = await loadVisa(db, enquiry.id);
  const crmHospital = await findCrmHospital(crm, enquiry, visa?.hospitalName);
  let force = sharing.length > 0;
  let includeEmail = true;
  // at most one more try for each of the two duplicate checks
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await crm.create({ ...buildCrmLead(enquiry, patient, match, previousRef, includeEmail, crmHospital, context, visa), ...(force ? { force: true } : {}) });
    if (result.ok) return { id: result.id, refId: result.refId, match, previousRef };
    // the CRM compares the number without its country code, so another patient can trigger this
    if (result.duplicate === "phone") force = true;
    else includeEmail = false;
  }
  throw new CrmError("CRM kept reporting a duplicate");
}

export type DeliveryOutcome = "delivered" | "failed" | "skipped";

export async function deliverEnquiry(db: MtDb, crm: CrmClient, enquiryId: string, now = new Date()): Promise<DeliveryOutcome> {
  // claim the row, so the immediate send and the scheduled job cannot both create the lead
  const [claim] = await db
    .update(mtCrmDeliveries)
    .set({ lockedUntil: new Date(now.getTime() + LOCK_MS), updatedAt: now })
    .where(and(
      eq(mtCrmDeliveries.enquiryId, enquiryId),
      eq(mtCrmDeliveries.state, "pending"),
      or(isNull(mtCrmDeliveries.lockedUntil), lt(mtCrmDeliveries.lockedUntil, now)),
    ))
    .returning();
  if (!claim) return "skipped";

  const [enquiry] = await db.select().from(mtEnquiries).where(eq(mtEnquiries.id, enquiryId)).limit(1);
  if (!enquiry) return "skipped";

  try {
    const lead = await send(db, crm, enquiry);
    // best effort: a file that cannot go now is retried by the scheduled cycle
    await deliverFiles(db, crm, enquiryId, lead.id, enquiry.ref, now).catch(() => 0);
    await db.update(mtCrmDeliveries).set({
      state: "delivered", crmLeadId: lead.id, crmRef: lead.refId, match: lead.match, previousRef: lead.previousRef,
      attempts: claim.attempts + 1, lockedUntil: null, lastError: null, deliveredAt: now, crmMissing: false, updatedAt: now,
    }).where(eq(mtCrmDeliveries.enquiryId, enquiryId));
    await db.insert(mtEnquiryEvents).values({ enquiryId, type: "crm", detail: `Sent as ${lead.refId}`, createdAt: now });
    return "delivered";
  } catch (error) {
    const message = error instanceof CrmError ? error.message : "Unexpected error while sending";
    const wait = now.getTime() - claim.createdAt.getTime() < MT_CRM_ATTENTION_MS ? QUICK_RETRY_MS : SLOW_RETRY_MS;
    await db.update(mtCrmDeliveries).set({
      attempts: claim.attempts + 1, lockedUntil: null, lastError: message,
      nextAttemptAt: new Date(now.getTime() + wait), updatedAt: now,
    }).where(eq(mtCrmDeliveries.enquiryId, enquiryId));
    console.error(`[medical-tourism] CRM delivery failed for ${enquiry.ref}: ${message}`);
    return "failed";
  }
}

/**
 * A person has acted when the status has left "new" or someone has added a remark.
 * Closing a lead as junk or lost is not a reply.
 */
const CLOSED_IN_CRM = ["junk", "lost", "not_interested"];

async function syncOne(db: MtDb, crm: CrmClient, delivery: typeof mtCrmDeliveries.$inferSelect, now: Date) {
  const lead = (await crm.search(delivery.crmRef!)).find((item) => item.refId === delivery.crmRef);
  const where = eq(mtCrmDeliveries.enquiryId, delivery.enquiryId);
  if (!lead) {
    await db.update(mtCrmDeliveries).set({ crmMissing: true, crmSyncedAt: now, updatedAt: now }).where(where);
    return;
  }

  const [enquiry] = await db
    .select({ status: mtEnquiries.status, firstRepliedAt: mtEnquiries.firstRepliedAt })
    .from(mtEnquiries)
    .where(eq(mtEnquiries.id, delivery.enquiryId))
    .limit(1);
  if (enquiry) {
    const status = lead.status ?? "new";
    if (CLOSED_IN_CRM.includes(status)) {
      if (enquiry.status === "new") {
        await db.update(mtEnquiries).set({ status: "closed", updatedAt: now }).where(eq(mtEnquiries.id, delivery.enquiryId));
      }
    } else if (!enquiry.firstRepliedAt) {
      let repliedAt = status !== "new" ? now : null;
      if (!repliedAt) {
        const times = (await crm.remarks(lead.id))
          .filter((remark) => ["remark_added", "note_added"].includes(remark.type) && remark.performedBy && remark.performedBy !== crm.userId())
          .map((remark) => new Date(remark.createdAt ?? now).getTime());
        if (times.length) repliedAt = new Date(Math.min(...times));
      }
      if (repliedAt) {
        await db.update(mtEnquiries)
          .set({ firstRepliedAt: repliedAt, status: enquiry.status === "new" ? "contacted" : enquiry.status, updatedAt: now })
          .where(eq(mtEnquiries.id, delivery.enquiryId));
        await db.insert(mtEnquiryEvents).values({ enquiryId: delivery.enquiryId, type: "replied", detail: "seen in CRM", createdAt: now });
      }
    }
  }

  await db.update(mtCrmDeliveries)
    .set({ crmStatus: lead.status, crmHandler: lead.assignedToName, crmMissing: false, crmSyncedAt: now, updatedAt: now })
    .where(where);
}

/** One scheduled run: send what is due, then refresh what has been sent. */
export async function runCrmCycle(db: MtDb, crm: CrmClient, now = new Date(), clock: () => number = Date.now) {
  const started = clock();
  const timeLeft = () => clock() - started < RUN_BUDGET_MS;
  const result = { delivered: 0, failed: 0, synced: 0 };

  const due = await db
    .select({ id: mtCrmDeliveries.enquiryId })
    .from(mtCrmDeliveries)
    .innerJoin(mtEnquiries, eq(mtEnquiries.id, mtCrmDeliveries.enquiryId))
    .where(and(eq(mtCrmDeliveries.state, "pending"), lte(mtCrmDeliveries.nextAttemptAt, now)))
    .orderBy(asc(mtCrmDeliveries.nextAttemptAt))
    .limit(20);
  for (const { id } of due) {
    if (!timeLeft()) return result;
    const outcome = await deliverEnquiry(db, crm, id, now);
    if (outcome !== "skipped") result[outcome]++;
  }

  // files that could not be sent with their lead (CRM or storage was briefly unavailable)
  // the table may not exist yet on a database that has not been updated: never let that stop the cycle
  const unsent = await db
    .select({ enquiryId: mtEnquiryFiles.enquiryId, leadId: mtCrmDeliveries.crmLeadId, ref: mtEnquiries.ref })
    .from(mtEnquiryFiles)
    .innerJoin(mtCrmDeliveries, eq(mtCrmDeliveries.enquiryId, mtEnquiryFiles.enquiryId))
    .innerJoin(mtEnquiries, eq(mtEnquiries.id, mtEnquiryFiles.enquiryId))
    .where(and(isNull(mtEnquiryFiles.crmDeliveredAt), eq(mtCrmDeliveries.state, "delivered")))
    .limit(10)
    .catch(() => []);
  for (const row of unsent) {
    if (!timeLeft()) return result;
    if (row.enquiryId && row.leadId) await deliverFiles(db, crm, row.enquiryId, row.leadId, row.ref, now).catch(() => 0);
  }

  const stale = await db
    .select()
    .from(mtCrmDeliveries)
    .where(and(
      eq(mtCrmDeliveries.state, "delivered"),
      gte(mtCrmDeliveries.createdAt, new Date(now.getTime() - SYNC_FOR_DAYS * 24 * 60 * MINUTE)),
      or(isNull(mtCrmDeliveries.crmSyncedAt), lt(mtCrmDeliveries.crmSyncedAt, new Date(now.getTime() - SYNC_EVERY_MS))),
    ))
    // never-synced rows sort first
    .orderBy(asc(mtCrmDeliveries.crmSyncedAt))
    .limit(25);
  for (const delivery of stale) {
    if (!timeLeft()) break;
    try {
      await syncOne(db, crm, delivery, now);
      result.synced++;
    } catch (error) {
      console.error(`[medical-tourism] CRM status read failed: ${error instanceof CrmError ? error.message : "unexpected error"}`);
      break; // the CRM is unavailable: try again at the next run
    }
  }
  return result;
}

/** A person asks for an enquiry to be sent now: a held one, or one that went missing. */
export async function resendEnquiry(db: MtDb, crm: CrmClient, enquiryId: string, now = new Date()): Promise<DeliveryOutcome> {
  await db.update(mtCrmDeliveries)
    .set({ state: "pending", nextAttemptAt: now, crmMissing: false, updatedAt: now })
    .where(and(
      eq(mtCrmDeliveries.enquiryId, enquiryId),
      or(eq(mtCrmDeliveries.crmMissing, true), eq(mtCrmDeliveries.state, "held")),
    ));
  return deliverEnquiry(db, crm, enquiryId, now);
}

/** Counts for the top of the coordinator screen. */
export async function crmSummary(db: MtDb, now = new Date()) {
  const pending = eq(mtCrmDeliveries.state, "pending");
  const [waiting] = await db.select({ n: count() }).from(mtCrmDeliveries).where(pending);
  const [attention] = await db.select({ n: count() }).from(mtCrmDeliveries)
    .where(and(pending, lte(mtCrmDeliveries.createdAt, new Date(now.getTime() - MT_CRM_ATTENTION_MS))));
  const [missing] = await db.select({ n: count() }).from(mtCrmDeliveries).where(eq(mtCrmDeliveries.crmMissing, true));
  const [held] = await db.select({ n: count() }).from(mtCrmDeliveries).where(eq(mtCrmDeliveries.state, "held"));
  return { waiting: waiting.n, attention: attention.n, missing: missing.n, held: held.n };
}
