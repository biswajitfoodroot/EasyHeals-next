import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { listTemplates, saveTemplate, templateSchema } from "@/lib/medical-tourism/server/directory";
import { clientIp, MT_MANAGER_ROLES, MT_STAFF_ROLES, readBody, staffRequest } from "@/lib/medical-tourism/server/http";

export const GET = (req: NextRequest) => staffRequest(req, MT_STAFF_ROLES, async () => ({ data: await listTemplates(db) }));

export const PUT = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const input = await readBody(req, templateSchema);
    await saveTemplate(db, input, auth.userId);
    await writeAuditLog({ actorUserId: auth.userId, action: "mt_template_saved", entityType: "mt_template", entityId: input.key, ipAddress: clientIp(req) });
  });
