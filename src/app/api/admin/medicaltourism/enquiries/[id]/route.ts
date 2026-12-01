import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { getEnquiry, updateEnquiry, updateSchema } from "@/lib/medical-tourism/server/enquiries";
import { clientIp, MT_STAFF_ROLES, readBody, staffRequest } from "@/lib/medical-tourism/server/http";

type Context = { params: Promise<{ id: string }> };

/** Full enquiry with contact details; every view is recorded. */
export const GET = async (req: NextRequest, { params }: Context) => {
  const { id } = await params;
  return staffRequest(req, MT_STAFF_ROLES, async (auth) => {
    const data = await getEnquiry(db, id);
    await writeAuditLog({ actorUserId: auth.userId, action: "mt_enquiry_viewed", entityType: "mt_enquiry", entityId: id, ipAddress: clientIp(req) });
    return { data };
  });
};

export const PATCH = async (req: NextRequest, { params }: Context) => {
  const { id } = await params;
  return staffRequest(req, MT_STAFF_ROLES, async (auth) => {
    const update = await readBody(req, updateSchema);
    const result = await updateEnquiry(db, id, update, auth.userId);
    // the note itself is left out of the audit trail
    const { note, ...changes } = update;
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_enquiry_updated", entityType: "mt_enquiry", entityId: id,
      ipAddress: clientIp(req), changes: { ...changes, noteAdded: Boolean(note) },
    });
    return result;
  });
};
