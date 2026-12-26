/** Files attached to an enquiry: stored against a verified number, claimed by the enquiry, sent to the CRM. */
import { and, eq, gte, inArray, isNull } from "drizzle-orm";

import { mtEnquiryEvents, mtEnquiryFiles } from "@/db/mt-schema";
import { MT_UPLOAD_MAX_FILES_VISA } from "@/lib/medical-tourism/uploads";
import { crmDocType } from "@/lib/medical-tourism/visa-request";
import { blobFetch } from "@/lib/storage/blob";

import type { CrmClient } from "./crm-client";
import type { MtDb } from "./db";

const HOUR = 60 * 60 * 1000;

/** Unclaimed files this number uploaded in the last hour; capped so uploads cannot be used as free storage. */
export async function unclaimedFileCount(db: MtDb, phoneHash: string, now = new Date()): Promise<number> {
  const rows = await db
    .select({ id: mtEnquiryFiles.id })
    .from(mtEnquiryFiles)
    .where(and(eq(mtEnquiryFiles.phoneHash, phoneHash), isNull(mtEnquiryFiles.enquiryId), gte(mtEnquiryFiles.createdAt, new Date(now.getTime() - HOUR))));
  return rows.length;
}

/** The enquiry takes the files that belong to its (verified) number and are still free. */
export async function claimFiles(db: MtDb, enquiryId: string, phoneHash: string, fileIds: string[]): Promise<number> {
  if (!fileIds.length) return 0;
  const claimed = await db
    .update(mtEnquiryFiles)
    .set({ enquiryId })
    .where(and(inArray(mtEnquiryFiles.id, fileIds.slice(0, MT_UPLOAD_MAX_FILES_VISA)), eq(mtEnquiryFiles.phoneHash, phoneHash), isNull(mtEnquiryFiles.enquiryId)))
    .returning({ id: mtEnquiryFiles.id });
  return claimed.length;
}

/** Sends the enquiry's files to the lead's Docs tab. A file that fails stays unsent and is retried next cycle. */
export async function deliverFiles(db: MtDb, crm: CrmClient, enquiryId: string, leadId: string, ref: string, now = new Date()): Promise<number> {
  const files = await db
    .select()
    .from(mtEnquiryFiles)
    .where(and(eq(mtEnquiryFiles.enquiryId, enquiryId), isNull(mtEnquiryFiles.crmDeliveredAt)));
  let sent = 0;
  for (const file of files) {
    try {
      const bytes = await blobFetch(file.url);
      await crm.uploadDocument(leadId, { bytes, filename: file.filename, mimeType: file.mimeType, docType: crmDocType(file.filename), notes: `Attached by the patient on the website (${ref})` });
      await db.update(mtEnquiryFiles).set({ crmDeliveredAt: now }).where(eq(mtEnquiryFiles.id, file.id));
      sent++;
    } catch {
      console.error(`[medical-tourism] a file for ${ref} could not be sent to the CRM yet`);
    }
  }
  if (sent) await db.insert(mtEnquiryEvents).values({ enquiryId, type: "crm", detail: `${sent} file${sent === 1 ? "" : "s"} sent to the CRM`, createdAt: now });
  return sent;
}
