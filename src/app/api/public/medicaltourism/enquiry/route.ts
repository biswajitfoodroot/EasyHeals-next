import { after, type NextRequest } from "next/server";

import { db } from "@/db/client";
import { MT_WHATSAPP_NUMBER, mtCrmQueueEnabled, mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { deliverEnquiry } from "@/lib/medical-tourism/server/crm-delivery";
import { AppError } from "@/lib/errors/app-error";
import { createEnquiry, enquirySchema } from "@/lib/medical-tourism/server/enquiries";
import { claimFiles } from "@/lib/medical-tourism/server/enquiry-files";
import { checkVerifyToken } from "@/lib/medical-tourism/server/phone-verify";
import { MT_PHONE_CODE_REQUIRED } from "@/lib/medical-tourism/verification";
import { hashPhone } from "@/lib/security/encryption";
import { rateLimitResponse } from "@/lib/security/rate-limit";
import { publicPost } from "@/lib/medical-tourism/server/http";

/** Patient enquiry. No account or payment; consent is required by the schema. */
export const POST = (req: NextRequest) =>
  publicPost(req, enquirySchema, async (input, ipHash) => {
    // a confirmed number is the normal path; one without WhatsApp is captured but marked as not confirmed
    const phoneHash = hashPhone(input.phone);
    const phoneVerified = checkVerifyToken(input.verifyToken, phoneHash);
    if (!phoneVerified) {
      // a patient without WhatsApp can still be captured, marked as not confirmed, with a tighter limit
      if (MT_PHONE_CODE_REQUIRED && !input.unverified) {
        throw new AppError("AUTH_OTP_EXPIRED", "Number not verified", "Please confirm your WhatsApp number to send the enquiry.", 401);
      }
      const limited = await rateLimitResponse(req, "mt_unverified", MT_PHONE_CODE_REQUIRED ? 3 : 10, 3600);
      if (limited) throw new AppError("RATE_LEAD_FLOOD", "Unverified enquiry limit", "Too many enquiries. Please try again later.", 429);
    }
    const queueForCrm = mtCrmQueueEnabled();
    const { ref, id } = await createEnquiry(db, input, ipHash, new Date(), { queueForCrm, phoneVerified });
    if (id && (phoneVerified || !MT_PHONE_CODE_REQUIRED)) await claimFiles(db, id, phoneHash, input.fileIds).catch(() => 0);
    const settings = mtCrmSettings();
    // after the reply, so the patient never waits for the CRM; the scheduled job retries failures
    if (queueForCrm && id && settings) {
      after(() => deliverEnquiry(db, createCrmClient(settings), id).catch(() => console.error("[medical-tourism] CRM delivery could not run")));
    }
    return { ref, whatsapp: MT_WHATSAPP_NUMBER };
  });
