/**
 * An enquiry from a patient in India who is not signed in (the /enquiry page).
 *
 * It is stored as a callback request, so the existing job delivers it to the CRM. The number is not
 * verified, so nothing already held about that patient is changed: the name and city typed here stay
 * on the enquiry itself.
 */
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";

import { consentRecords, hospitals, leadEvents, leads, outboxEvents, patients } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { enquiryContextSchema } from "@/lib/enquiry-context";
import { indianMobile } from "@/lib/indian-mobile";
import { encryptPhone, hashPhone } from "@/lib/security/encryption";

type Db = typeof AppDb;

export const ENQUIRY_SOURCE = "web_enquiry";
/** the lead event that holds what the enquiry says about itself (need, doctor, page, ad click ids) */
export const ENQUIRY_CONTEXT_EVENT = "enquiry_context";

export const enquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().max(20).transform((v, ctx) => {
    const phone = indianMobile(v);
    if (!phone) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid mobile number" });
    return phone ?? "";
  }),
  /** the guest form on a doctor or hospital page does not ask for it */
  city: z.string().trim().min(2).max(80).optional(),
  message: z.string().trim().min(5).max(1000),
  consent: z.literal(true),
  context: enquiryContextSchema.optional(),
  /** hidden from people; only a script fills it in */
  website: z.string().max(200).optional(),
});

export type Enquiry = z.output<typeof enquirySchema>;

const HOUR = 60 * 60 * 1000;

/** Saves the enquiry and queues it for the CRM. Pressing Send twice records it once. */
export async function createDomesticEnquiry(db: Db, input: Enquiry, ipHash: string, now = new Date()): Promise<{ ref: string }> {
  const phoneHash = hashPhone(input.phone);
  let [patient] = await db.select({ id: patients.id, phoneEncrypted: patients.phoneEncrypted }).from(patients).where(eq(patients.phoneHash, phoneHash)).limit(1);
  if (!patient) {
    [patient] = await db.insert(patients).values({ phoneHash, phoneEncrypted: encryptPhone(input.phone) }).returning({ id: patients.id, phoneEncrypted: patients.phoneEncrypted });
  } else if (!patient.phoneEncrypted) {
    await db.update(patients).set({ phoneEncrypted: encryptPhone(input.phone) }).where(eq(patients.id, patient.id));
  }

  const [same] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.patientId, patient.id), eq(leads.source, ENQUIRY_SOURCE), eq(leads.medicalSummary, input.message), gt(leads.createdAt, new Date(now.getTime() - HOUR))))
    .limit(1);
  if (same) return { ref: `CB-${same.id.slice(0, 8)}` };

  // only a hospital the site really lists is kept
  const hospitalId = input.context?.hospitalId
    ? (await db.select({ id: hospitals.id }).from(hospitals).where(eq(hospitals.id, input.context.hospitalId)).limit(1))[0]?.id ?? null
    : null;
  const [consent] = await db
    .insert(consentRecords)
    .values({ patientId: patient.id, purpose: ENQUIRY_SOURCE, granted: true, grantedAt: now, ipHash })
    .returning({ id: consentRecords.id });
  const [lead] = await db
    .insert(leads)
    .values({
      fullName: input.name,
      city: input.city ?? null,
      hospitalId,
      phone: phoneHash, // never the number itself
      phoneHash,
      patientId: patient.id,
      consentRecordId: consent.id,
      medicalSummary: input.message,
      source: ENQUIRY_SOURCE,
      sourcePlatform: "easyheals_platform",
      status: "new",
      createdAt: now,
    })
    .returning({ id: leads.id });
  if (input.context) {
    const { hospitalId: _claimed, ...context } = input.context;
    void _claimed;
    // best effort: the enquiry itself must never fail because its extra detail could not be saved
    await db.insert(leadEvents).values({ leadId: lead.id, type: ENQUIRY_CONTEXT_EVENT, metadata: context, createdAt: now }).catch(() => undefined);
  }
  // not best-effort: an enquiry that is never queued would never be answered
  await db.insert(outboxEvents).values({ topic: "lead.created", payload: { leadId: lead.id, patientId: patient.id }, status: "pending", availableAt: now });
  return { ref: `CB-${lead.id.slice(0, 8)}` };
}
