import { after, type NextRequest } from "next/server";

import { db } from "@/db/client";
import { mtCrmQueueEnabled, mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { deliverEnquiry } from "@/lib/medical-tourism/server/crm-delivery";
import { createEnquiry, enquirySchema } from "@/lib/medical-tourism/server/enquiries";
import { publicPost } from "@/lib/medical-tourism/server/http";

/** Patient enquiry. No account or payment; consent is required by the schema. */
export const POST = (req: NextRequest) =>
  publicPost(req, enquirySchema, async (input, ipHash) => {
    const queueForCrm = mtCrmQueueEnabled();
    const { ref, id } = await createEnquiry(db, input, ipHash, new Date(), { queueForCrm });
    const settings = mtCrmSettings();
    // after the reply, so the patient never waits for the CRM; the scheduled job retries failures
    if (queueForCrm && id && settings) {
      after(() => deliverEnquiry(db, createCrmClient(settings), id).catch(() => console.error("[medical-tourism] CRM delivery could not run")));
    }
    return { ref };
  });
