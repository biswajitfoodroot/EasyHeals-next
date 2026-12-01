import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { clientIp, MT_MANAGER_ROLES, readBody, staffRequest } from "@/lib/medical-tourism/server/http";
import { listPartnerRequests, partnerRequestUpdateSchema, updatePartnerRequest } from "@/lib/medical-tourism/server/partner-requests";

/** Includes contact details, so every view is recorded. */
export const GET = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const data = await listPartnerRequests(db);
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_partner_requests_viewed", entityType: "mt_partner_request",
      ipAddress: clientIp(req), changes: { count: data.length },
    });
    return { data };
  });

export const PATCH = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const update = await readBody(req, partnerRequestUpdateSchema);
    await updatePartnerRequest(db, update, auth.userId);
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_partner_request_updated", entityType: "mt_partner_request", entityId: update.id,
      ipAddress: clientIp(req), changes: { status: update.status },
    });
  });
