/**
 * Sends website appointment and callback requests to the CRM as leads (action register I1, I2).
 *
 * The website and the CRM have separate databases. The website records each request and queues an
 * event (outbox_events); this module turns those events into CRM leads through the CRM's existing
 * lead API, the same connection Medical Tourism enquiries use.
 *
 *  - A request is sent once. Before creating a lead the CRM is searched for this request's reference,
 *    so a retry after an unclear failure never makes a second lead.
 *  - A CRM that cannot be reached only delays the request (retried every 5 minutes, then hourly); it is never dropped.
 *  - Cancelled or finished appointments need no follow-up and are marked skipped, not sent.
 *  - Requests older than the back-fill window are left waiting, not sent, so an old backlog never lands on advisors by surprise.
 */
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";

import { doctors, hospitals, leadEvents, leads as websiteLeads, outboxEvents, patients, appointments } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { splitPhone } from "@/lib/medical-tourism/dial-codes";
import { matchCrmHospital } from "@/lib/medical-tourism/server/crm-delivery";
import { CrmError, type CrmClient, type CrmHospital, type CrmLead } from "@/lib/medical-tourism/server/crm-client";
import { decryptPhone } from "@/lib/security/encryption";
import { ENQUIRY_CONTEXT_EVENT, ENQUIRY_SOURCE } from "@/lib/domestic-enquiry";
import { contextToSource, NEED_LABEL, type EnquiryContext } from "@/lib/enquiry-context";
import { networkHospitalIds } from "@/lib/network-contact";
import { isNearEnough, MAX_OFFER_KM, networkDoctorMatches, networkHospitalMatches } from "@/lib/network-match";
import { markDocumentSent, sharedDocumentsFor, type SharedDocument } from "@/lib/appointment-documents";

type Db = typeof AppDb;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const DOMESTIC_TOPICS = ["appointment.created", "appointment.booked", "appointment.cancelled", "lead.created"] as const;

/** Appointment statuses that still need a person to follow up. */
const OPEN_APPOINTMENT = ["requested", "confirmed"];

const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");
const plainName = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

function samePhone(lead: CrmLead, phone: string): boolean {
  const target = digits(phone);
  const number = digits(lead.phone);
  return number === target || digits(lead.countryCode) + number.replace(/^0+/, "") === target;
}

/** The word of a hospital's name that finds it in the CRM's hospital search. */
function searchTerm(name: string): string {
  const words = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length >= 3 && !["hospital", "hospitals", "the", "and", "pvt", "ltd", "private", "limited"].includes(w));
  return words.sort((a, b) => b.length - a.length)[0] ?? name;
}

async function findCrmHospital(crm: CrmClient, name: string | null, city: string | null): Promise<CrmHospital | null> {
  if (!name) return null;
  try {
    return matchCrmHospital(await crm.hospitals(searchTerm(name)), name, city);
  } catch {
    return null; // a failed look-up never holds the lead back; the hospital is named in the remark
  }
}

/** Everything about one request that the lead needs. */
export type RequestDetails = {
  /** reference used to recognise this request in the CRM, e.g. APT-1a2b3c4d */
  ref: string;
  kind: "appointment" | "callback";
  name: string;
  phone: string;
  city: string | null;
  hospitalId: string | null;
  /** the hospital's id in the CRM, once known (action register E5) */
  crmHospitalId: string | null;
  hospitalName: string | null;
  hospitalCity: string | null;
  doctorName: string | null;
  appointmentType: string | null;
  scheduledAt: Date | null;
  note: string | null;
  appointmentId: string | null;
  /** earlier prescriptions or reports the patient chose to share with the request */
  documents: SharedDocument[];
  /** the requested hospital is not in the EasyHeals network (decided on the server, never by the client) */
  notInNetwork?: boolean;
  /** two or three network hospitals that fit, for the advisor to offer */
  suggestions?: string[];
  /** network doctors of the same speciality and similar experience, near the hospital asked for */
  doctorSuggestions?: string[];
  /** what the enquiry said about itself: need, page, ad click ids (guest enquiries only) */
  context?: EnquiryContext | null;
};

export function buildDomesticLead(details: RequestDetails, hospital: CrmHospital | null, previousRef: string | null, match: "new" | "requery" | "shared_phone") {
  const { countryCode, national } = splitPhone(details.phone);
  const when = details.scheduledAt ? details.scheduledAt.toISOString().slice(0, 16).replace("T", " ") + " UTC" : null;
  // the label comes first because the CRM list shows only the start of a remark
  const notes = [
    match === "requery" ? `RE-QUERY of ${previousRef}` : match === "shared_phone" ? `Shares a phone with ${previousRef}` : null,
    details.kind === "appointment" ? `Website appointment request ${details.ref}` : `Website callback request ${details.ref}`,
    details.notInNetwork && details.hospitalName ? `Asked for ${details.hospitalName} (not in network)${details.suggestions?.length ? `: offer ${details.suggestions.join("; ")}` : `: no network hospital within ${MAX_OFFER_KM} km`}` : null,
    details.notInNetwork && details.doctorSuggestions?.length ? `Offer doctors: ${details.doctorSuggestions.join("; ")}` : null,
    details.hospitalName ? `Hospital: ${details.hospitalName}${details.hospitalCity ? `, ${details.hospitalCity}` : ""}${hospital ? "" : " (not matched in CRM: please choose it)"}` : null,
    details.context?.need ? `Need: ${NEED_LABEL[details.context.need]}` : null,
    details.doctorName || details.context?.doctorName ? `Doctor: ${details.doctorName ?? details.context?.doctorName}` : null,
    details.appointmentType ? `Type: ${details.appointmentType.replace(/_/g, " ")}` : null,
    when ? `Requested for: ${when}` : null,
    details.note ? `Patient note: ${details.note.slice(0, 300)}` : null,
    details.documents.length ? `Shared documents (${details.documents.length}): ${details.documents.slice(0, 5).map(describeDocument).join('; ')}` : null,
  ].filter(Boolean).join(" | ");

  return {
    name: details.name,
    phone: national,
    countryCode,
    ...(details.city ? { city: details.city } : {}),
    medicalIssue: details.note?.slice(0, 200) || (details.kind === "appointment" ? "Appointment request" : "Callback request"),
    ...(hospital ? { hospitalId: hospital.id } : {}),
    source: "website",
    status: "new",
    notes,
    utmParams: {
      web_ref: details.ref,
      channel: details.kind === "appointment" ? "appointment" : "callback",
      ...(details.hospitalName ? { hospital: details.hospitalName } : {}),
      ...contextToSource(details.context),
      ...(match === "requery" ? { requery: true, is_duplicate: true, previous_ref: previousRef } : {}),
      ...(match === "shared_phone" ? { shared_phone_with: previousRef } : {}),
    },
  };
}

/** Creates the lead unless the CRM already holds one for this request. */
async function sendToCrm(crm: CrmClient, details: RequestDetails): Promise<{ id: string; refId: string; crmHospital: CrmHospital | null }> {
  const matches = await crm.search(splitPhone(details.phone).national);

  const own = matches.find((lead) => lead.utmParams.web_ref === details.ref);
  if (own) return { id: own.id, refId: own.refId, crmHospital: null };

  const sharing = matches.filter((lead) => samePhone(lead, details.phone)).sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const samePerson = sharing.find((lead) => plainName(lead.name) === plainName(details.name));
  const previousRef = (samePerson ?? sharing[0])?.refId ?? null;
  const match = samePerson ? "requery" : sharing.length ? "shared_phone" : "new";
  // a hospital whose CRM id is already known needs no look-up
  const hospital = details.crmHospitalId
    ? { id: details.crmHospitalId, name: details.hospitalName ?? "", city: details.hospitalCity }
    : await findCrmHospital(crm, details.hospitalName, details.hospitalCity);

  let force = sharing.length > 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await crm.create({ ...buildDomesticLead(details, hospital, previousRef, match), ...(force ? { force: true } : {}) });
    if (result.ok) return { id: result.id, refId: result.refId, crmHospital: hospital };
    force = true; // the CRM compares numbers without the country code, so another patient can trigger this
  }
  throw new CrmError("CRM kept reporting a duplicate");
}

type Loaded = { outcome: "send"; details: RequestDetails } | { outcome: "skip"; reason: string } | { outcome: "unusable"; reason: string };

/** Reads the request an event is about and decides whether it still needs the CRM. */
export async function loadRequest(db: Db, topic: string, payload: Record<string, unknown>): Promise<Loaded> {
  const isLead = topic === "lead.created";
  const id = String(isLead ? payload.leadId ?? "" : payload.appointmentId ?? "");
  if (!id) return { outcome: "unusable", reason: "no reference in the event" };

  let patientId: string | null = null, hospitalId: string | null = null, doctorId: string | null = null;
  let scheduledAt: Date | null = null, note: string | null = null, type: string | null = null;
  // an enquiry from someone not signed in carries its own name and city
  let enquirer: { name: string; city: string | null } | null = null;
  let context: EnquiryContext | null = null;

  if (isLead) {
    const [row] = await db.select().from(websiteLeads).where(eq(websiteLeads.id, id)).limit(1);
    if (!row) return { outcome: "skip", reason: "the callback request no longer exists" };
    if (row.status !== "new") return { outcome: "skip", reason: `callback already ${row.status}` };
    patientId = row.patientId ?? null; hospitalId = row.hospitalId ?? null;
    scheduledAt = row.preferredSlotDate ?? null; note = row.medicalSummary ?? null;
    if (row.source === ENQUIRY_SOURCE) {
      enquirer = { name: row.fullName, city: row.city ?? null };
      // best effort: a context that cannot be read never holds the lead back
      try {
        const [event] = await db.select({ metadata: leadEvents.metadata }).from(leadEvents)
          .where(and(eq(leadEvents.leadId, id), eq(leadEvents.type, ENQUIRY_CONTEXT_EVENT))).limit(1);
        context = (event?.metadata as EnquiryContext | null | undefined) ?? null;
      } catch {
        context = null;
      }
    }
  } else {
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
    if (!row) return { outcome: "skip", reason: "the appointment no longer exists" };
    if (!OPEN_APPOINTMENT.includes(row.status)) return { outcome: "skip", reason: `appointment is ${row.status}` };
    patientId = row.patientId; hospitalId = row.hospitalId ?? null; doctorId = row.doctorId ?? null;
    scheduledAt = row.scheduledAt ?? null; note = row.patientNotes ?? null; type = row.type ?? null;
  }

  if (!patientId) return { outcome: "unusable", reason: "no patient on the request" };
  const [patient] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
  if (!patient?.phoneEncrypted) return { outcome: "unusable", reason: "the patient has no phone number on file" };

  let phone: string;
  try {
    phone = decryptPhone(patient.phoneEncrypted);
  } catch {
    return { outcome: "unusable", reason: "the patient's phone number could not be read" };
  }
  if (digits(phone).length < 7) return { outcome: "unusable", reason: "the patient's phone number is not valid" };

  const [hospital] = hospitalId ? await db.select({ name: hospitals.name, city: hospitals.city, state: hospitals.state, crmHospitalId: hospitals.crmHospitalId, specialties: hospitals.specialties, latitude: hospitals.latitude, longitude: hospitals.longitude }).from(hospitals).where(eq(hospitals.id, hospitalId)).limit(1) : [];
  const doctorColumns = { id: doctors.id, name: doctors.fullName, specialization: doctors.specialization, years: doctors.yearsOfExperience };
  let [doctor] = doctorId ? await db.select(doctorColumns).from(doctors).where(eq(doctors.id, doctorId)).limit(1) : [];
  // a callback carries the doctor's name only: find the record (best effort), the one at the hospital first
  const askedDoctor = context?.doctorName?.trim();
  if (!doctor && askedDoctor) {
    try {
      const named = await db.select({ ...doctorColumns, hospitalId: doctors.hospitalId }).from(doctors).where(sql`lower(${doctors.fullName}) = lower(${askedDoctor})`).limit(5);
      const found = named.find((row) => row.hospitalId === hospitalId) ?? named[0];
      if (found) doctor = found;
    } catch {
      /* the lead goes out with the name alone */
    }
  }

  const documents = isLead ? [] : await sharedDocumentsFor(db, id);

  // a request for a hospital outside the network is tagged for the advisor, with network hospitals to offer
  let notInNetwork = false;
  let suggestions: string[] = [];
  let doctorSuggestions: string[] = [];
  if (hospitalId && hospital) {
    try {
      notInNetwork = !(await networkHospitalIds(db, [hospitalId])).has(hospitalId);
      if (notInNetwork) {
        const matches = await networkHospitalMatches(db, { hospitalId, city: hospital.city ?? null, state: hospital.state ?? null, latitude: hospital.latitude, longitude: hospital.longitude, departments: hospital.specialties ?? [], limit: 3 });
        suggestions = matches.filter(isNearEnough).map((m) => (m.city ? `${m.name} (${m.city})` : m.name));
        // doctors of the same speciality and similar experience, nearest to the hospital asked for
        if (doctor?.specialization) {
          const docs = await networkDoctorMatches(db, { doctorId: doctor.id, city: hospital.city ?? null, state: hospital.state ?? null, latitude: hospital.latitude, longitude: hospital.longitude, years: doctor.years ?? null, specialization: doctor.specialization, limit: 3 });
          doctorSuggestions = docs.filter(isNearEnough).map((d) => `${d.name} (${[d.speciality, d.yearsOfExperience ? `${d.yearsOfExperience} yrs` : null, d.hospitalName, d.city].filter(Boolean).join(", ")})`);
        }
      }
    } catch {
      notInNetwork = false; // a failed look-up never holds the lead back
    }
  }

  return {
    outcome: "send",
    details: {
      ref: `${isLead ? "CB" : "APT"}-${id.slice(0, 8)}`,
      kind: isLead ? "callback" : "appointment",
      name: enquirer?.name || patient.googleName || patient.displayAlias || "Website patient",
      phone,
      city: enquirer?.city || patient.city || null,
      hospitalId,
      crmHospitalId: hospital?.crmHospitalId ?? null,
      hospitalName: hospital?.name ?? null,
      hospitalCity: hospital?.city ?? null,
      doctorName: doctor?.name ?? null,
      appointmentType: type,
      scheduledAt,
      note,
      appointmentId: isLead ? null : id,
      documents,
      notInNetwork,
      suggestions,
      doctorSuggestions,
      context,
    },
  };
}

/**
 * Puts a patient's requests that could not be sent (no phone number then) back in the queue.
 * Called once the patient has saved a valid number. Returns how many events were requeued.
 */
export async function requeueUnusableForPatient(db: Db, patientId: string, now = new Date()): Promise<number> {
  const rows = await db
    .update(outboxEvents)
    .set({ status: "pending", availableAt: now })
    .where(and(
      eq(outboxEvents.status, "failed"),
      inArray(outboxEvents.topic, [...DOMESTIC_TOPICS]),
      sql`json_extract(${outboxEvents.payload}, '$.patientId') = ${patientId}`,
    ))
    .returning({ id: outboxEvents.id });
  return rows.length;
}

// ── Documents the patient chose to share ────────────────────────────────────────

const MIME_BY_TYPE: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const DOC_TYPE_LABEL = (docType: string | null) => (docType ? docType.replace(/_/g, " ") : "document");

/** "prescription: Knee review (12 Nov 2026)" — no file names, nothing personal beyond what the patient titled it. */
function describeDocument(doc: SharedDocument): string {
  const when = doc.docDate ? ` (${doc.docDate.toISOString().slice(0, 10)})` : "";
  return `${DOC_TYPE_LABEL(doc.docType)}${doc.title ? ": " + doc.title.slice(0, 60) : ""}${when}`;
}

class DocumentUploadError extends Error {}

/** Reads a document's file from storage (private). Replaced in tests. */
async function defaultReadDocument(url: string): Promise<Uint8Array> {
  const { blobFetch } = await import("@/lib/storage/blob");
  return blobFetch(url);
}

/**
 * Puts each shared document on the CRM lead, once. A document already sent is skipped, so a retry
 * never uploads it twice. Throws if any could not be sent, so the request is tried again later.
 */
async function attachDocuments(
  db: Db,
  crm: CrmClient,
  leadId: string,
  appointmentId: string,
  documents: SharedDocument[],
  readDocument: (url: string) => Promise<Uint8Array>,
): Promise<void> {
  let failed = 0;
  for (const doc of documents.filter((d) => !d.sent)) {
    try {
      const mimeType = MIME_BY_TYPE[doc.fileType.toLowerCase()];
      if (!mimeType) throw new DocumentUploadError("file type not accepted");
      const base = (doc.title || DOC_TYPE_LABEL(doc.docType)).replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 60).trim() || "document";
      await crm.uploadDocument(leadId, {
        bytes: await readDocument(doc.blobUrl),
        filename: `${base}.${doc.fileType.toLowerCase()}`,
        mimeType,
        docType: /prescription/i.test(doc.docType ?? "") ? "prescription" : "other",
        notes: `Shared by the patient when booking: ${describeDocument(doc)}`,
      });
      await markDocumentSent(db, appointmentId, doc.id);
    } catch {
      failed++;
    }
  }
  if (failed) throw new DocumentUploadError(`${failed} document${failed === 1 ? "" : "s"} could not be attached yet`);
}

/** After this many tries the lead stays and only the attachments are given up on. */
const MAX_DOCUMENT_RETRIES = 5;

export type CycleResult = { delivered: number; skipped: number; unusable: number; delayed: number; waiting: number };

/**
 * One run: claims waiting events (oldest first), sends each distinct request once, and records the outcome.
 * `backfillDays` is how far back a request may be and still be sent.
 */
export async function runDomesticCrmCycle(
  db: Db,
  crm: CrmClient,
  options: { now?: Date; limit?: number; backfillDays?: number; budgetMs?: number; clock?: () => number; readDocument?: (url: string) => Promise<Uint8Array> } = {},
): Promise<CycleResult> {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 25;
  const backfillDays = options.backfillDays ?? 45;
  const budgetMs = options.budgetMs ?? 40_000;
  const clock = options.clock ?? Date.now;
  const readDocument = options.readDocument ?? defaultReadDocument;
  const startedAt = clock();
  const cutoff = new Date(now.getTime() - backfillDays * DAY);
  const result: CycleResult = { delivered: 0, skipped: 0, unusable: 0, delayed: 0, waiting: 0 };

  const due = await db
    .select()
    .from(outboxEvents)
    .where(and(eq(outboxEvents.status, "pending"), inArray(outboxEvents.topic, [...DOMESTIC_TOPICS]), lte(outboxEvents.availableAt, now)))
    .orderBy(asc(outboxEvents.createdAt));

  // older than the window: leave waiting, untouched
  const recent = due.filter((event) => (event.createdAt ?? now) >= cutoff);
  result.waiting = due.length - recent.length;

  // one request can have several events (created, booked...): handle it once, finish them all together
  const groups = new Map<string, typeof recent>();
  for (const event of recent) {
    const payload = event.payload as Record<string, unknown>;
    const key = `${event.topic === "lead.created" ? "lead" : "appointment"}:${String(payload.leadId ?? payload.appointmentId ?? event.id)}`;
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }

  for (const events of [...groups.values()].slice(0, limit)) {
    if (clock() - startedAt > budgetMs) break;
    const ids = events.map((e) => e.id);
    // claim: another run that starts now must not take the same request
    const claimed = await db
      .update(outboxEvents)
      .set({ availableAt: new Date(now.getTime() + 3 * MINUTE) })
      .where(and(inArray(outboxEvents.id, ids), eq(outboxEvents.status, "pending"), lte(outboxEvents.availableAt, now)))
      .returning({ id: outboxEvents.id });
    if (claimed.length !== ids.length) continue;

    const finish = (status: string) => db.update(outboxEvents).set({ status }).where(inArray(outboxEvents.id, ids));
    try {
      const first = events[0];
      const loaded = await loadRequest(db, first.topic, first.payload as Record<string, unknown>);
      if (loaded.outcome === "skip") { await finish("skipped"); result.skipped++; continue; }
      if (loaded.outcome === "unusable") {
        console.error(`[crm-intake] cannot send a request: ${loaded.reason}`);
        await finish("failed"); result.unusable++; continue;
      }
      const lead = await sendToCrm(crm, loaded.details);
      // the lead exists (and is never created twice); now its attachments
      if (loaded.details.appointmentId && loaded.details.documents.length) {
        try {
          await attachDocuments(db, crm, lead.id, loaded.details.appointmentId, loaded.details.documents, readDocument);
        } catch (docError) {
          if (Math.max(...events.map((e) => e.retryCount)) + 1 < MAX_DOCUMENT_RETRIES) throw docError;
          // enough tries: keep the lead, stop retrying the files
          console.error(`[crm-intake] ${loaded.details.ref}: documents could not be attached after several tries`);
        }
      }
      await finish("processed");
      // remember the match, so this hospital is found directly next time
      if (loaded.details.hospitalId && !loaded.details.crmHospitalId && lead.crmHospital?.id) {
        await db.update(hospitals).set({ crmHospitalId: lead.crmHospital.id }).where(eq(hospitals.id, loaded.details.hospitalId)).catch(() => undefined);
      }
      console.log(`[crm-intake] ${loaded.details.ref} is ${lead.refId} in the CRM`);
      result.delivered++;
    } catch (error) {
      // the CRM did not answer or refused: try again later, never drop the request
      const retry = Math.max(...events.map((e) => e.retryCount)) + 1;
      await db.update(outboxEvents)
        .set({ retryCount: sql`${outboxEvents.retryCount} + 1`, availableAt: new Date(now.getTime() + (retry <= 3 ? 5 * MINUTE : 60 * MINUTE)) })
        .where(inArray(outboxEvents.id, ids));
      console.error(`[crm-intake] will retry: ${error instanceof CrmError ? error.message : "unexpected error"}`);
      result.delayed++;
    }
  }
  return result;
}
