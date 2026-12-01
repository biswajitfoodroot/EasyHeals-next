import type { NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { deletePrice, listPrices, priceSchema, savePrice } from "@/lib/medical-tourism/server/directory";
import { clientIp, MT_MANAGER_ROLES, readBody, staffRequest } from "@/lib/medical-tourism/server/http";

export const GET = (req: NextRequest) => staffRequest(req, MT_MANAGER_ROLES, async () => ({ data: await listPrices(db) }));

export const PUT = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const input = await readBody(req, priceSchema);
    await savePrice(db, input, auth.userId);
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_price_saved", entityType: "hospital", entityId: input.hospitalId,
      ipAddress: clientIp(req), changes: input,
    });
  });

export const DELETE = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const { id } = await readBody(req, z.object({ id: z.string().min(1).max(64) }));
    await deletePrice(db, id);
    await writeAuditLog({ actorUserId: auth.userId, action: "mt_price_deleted", entityType: "mt_price", entityId: id, ipAddress: clientIp(req) });
  });
