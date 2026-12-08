/**
 * Earlier prescriptions and reports a patient shares when booking.
 *
 * The patient picks from the documents already in their own account (or adds one while booking).
 * Only documents that belong to that patient can be shared. The chosen ones are recorded against the
 * appointment and then sent to the CRM lead with the request (lib/crm/domestic-delivery.ts).
 */
import { and, eq, inArray } from "drizzle-orm";

import { appointmentDocuments, healthDocuments } from "@/db/schema";
import type { db as AppDb } from "@/db/client";

type Db = typeof AppDb;

export const MAX_SHARED_DOCUMENTS = 10;

/** Records the documents shared with an appointment. Returns how many were recorded; others' documents are ignored. */
export async function shareDocumentsWithAppointment(db: Db, appointmentId: string, patientId: string, documentIds: string[]): Promise<number> {
  const wanted = [...new Set(documentIds)].slice(0, MAX_SHARED_DOCUMENTS);
  if (!wanted.length) return 0;

  // a document id that is not this patient's own is silently dropped
  const own = await db
    .select({ id: healthDocuments.id })
    .from(healthDocuments)
    .where(and(inArray(healthDocuments.id, wanted), eq(healthDocuments.patientId, patientId)));
  if (!own.length) return 0;

  await db
    .insert(appointmentDocuments)
    .values(own.map((doc) => ({ appointmentId, documentId: doc.id })))
    .onConflictDoNothing();
  return own.length;
}

export type SharedDocument = {
  id: string;
  title: string | null;
  docType: string | null;
  fileType: string;
  blobUrl: string;
  docDate: Date | null;
  /** already on the CRM lead */
  sent: boolean;
};

/** The documents shared with an appointment, with where their files are kept. */
export async function sharedDocumentsFor(db: Db, appointmentId: string): Promise<SharedDocument[]> {
  const rows = await db
    .select({
      id: healthDocuments.id,
      title: healthDocuments.title,
      docType: healthDocuments.docType,
      fileType: healthDocuments.fileType,
      blobUrl: healthDocuments.blobUrl,
      docDate: healthDocuments.docDate,
      crmSentAt: appointmentDocuments.crmSentAt,
    })
    .from(appointmentDocuments)
    .innerJoin(healthDocuments, eq(healthDocuments.id, appointmentDocuments.documentId))
    .where(eq(appointmentDocuments.appointmentId, appointmentId));
  return rows.map(({ crmSentAt, ...doc }) => ({ ...doc, sent: crmSentAt !== null }));
}

export async function markDocumentSent(db: Db, appointmentId: string, documentId: string, now = new Date()): Promise<void> {
  await db
    .update(appointmentDocuments)
    .set({ crmSentAt: now })
    .where(and(eq(appointmentDocuments.appointmentId, appointmentId), eq(appointmentDocuments.documentId, documentId)));
}
