import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { listPartners, partnerSchema, savePartner } from "@/lib/medical-tourism/server/directory";
import { clientIp, MT_MANAGER_ROLES, readBody, staffRequest } from "@/lib/medical-tourism/server/http";

export const GET = (req: NextRequest) => staffRequest(req, MT_MANAGER_ROLES, async () => ({ data: await listPartners(db) }));

export const PUT = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const input = await readBody(req, partnerSchema);
    const id = await savePartner(db, input, auth.userId);
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_partner_saved", entityType: "mt_partner", entityId: id,
      ipAddress: clientIp(req), changes: { active: input.active },
    });
    return { id };
  });
