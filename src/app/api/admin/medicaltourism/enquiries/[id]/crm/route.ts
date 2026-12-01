import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { AppError } from "@/lib/errors/app-error";
import { mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { resendEnquiry } from "@/lib/medical-tourism/server/crm-delivery";
import { clientIp, MT_STAFF_ROLES, staffRequest } from "@/lib/medical-tourism/server/http";

type Context = { params: Promise<{ id: string }> };

/** Send a queued enquiry to the CRM now. */
export const POST = async (req: NextRequest, { params }: Context) => {
  const { id } = await params;
  return staffRequest(req, MT_STAFF_ROLES, async (auth) => {
    const settings = mtCrmSettings();
    if (!settings) throw new AppError("SYS_CONFIG_MISSING", "CRM not set up", "The CRM connection is not set up.", 400);
    const outcome = await resendEnquiry(db, createCrmClient(settings), id);
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_enquiry_sent_to_crm", entityType: "mt_enquiry", entityId: id,
      ipAddress: clientIp(req), changes: { outcome },
    });
    if (outcome === "failed") throw new AppError("SYS_UNHANDLED", "CRM delivery failed", "The CRM did not accept it. It will be retried.", 502);
    if (outcome === "skipped") throw new AppError("VALIDATION_ERROR", "Not waiting", "This enquiry is not waiting to be sent, or is being sent now.", 409);
    return { ok: true };
  });
};
