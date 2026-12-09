import { after, type NextRequest } from "next/server";

import { db } from "@/db/client";
import { mtCrmQueueEnabled, mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { deliverEnquiry } from "@/lib/medical-tourism/server/crm-delivery";
import { AppError } from "@/lib/errors/app-error";
import { createEnquiry, enquirySchema } from "@/lib/medical-tourism/server/enquiries";
import { claimFiles } from "@/lib/medical-tourism/server/enquiry-files";
import { checkVerifyToken } from "@/lib/medical-tourism/server/phone-verify";
import { hashPhone } from "@/lib/security/encryption";
import { publicPost } from "@/lib/medical-tourism/server/http";

/** Patient enquiry. No account or payment; consent is required by the schema. */
export const POST = (req: NextRequest) =>
  publicPost(req, enquirySchema, async (input, ipHash) => {
    // nothing is stored or sent to the CRM from a number whose WhatsApp code was not confirmed
    const phoneHash = hashPhone(input.phone);
    if (!checkVerifyToken(input.verifyToken, phoneHash)) {
      throw new AppError("AUTH_OTP_EXPIRED", "Number not verified", "Please confirm your WhatsApp number to send the enquiry.", 401);
    }
    const queueForCrm = mtCrmQueueEnabled();
    const { ref, id } = await createEnquiry(db, input, ipHash, new Date(), { queueForCrm });
    if (id) await claimFiles(db, id, phoneHash, input.fileIds).catch(() => 0);
    const settings = mtCrmSettings();
    // after the reply, so the patient never waits for the CRM; the scheduled job retries failures
    if (queueForCrm && id && settings) {
      after(() => deliverEnquiry(db, createCrmClient(settings), id).catch(() => console.error("[medical-tourism] CRM delivery could not run")));
    }
    return { ref };
  });
