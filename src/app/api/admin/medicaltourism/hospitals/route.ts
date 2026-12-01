import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { listProfiles, profileSchema, saveProfile, searchHospitals } from "@/lib/medical-tourism/server/directory";
import { clientIp, MT_MANAGER_ROLES, readBody, staffRequest } from "@/lib/medical-tourism/server/http";

export const GET = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async () => {
    // ?profiles=all is used by the main Hospitals tab
    if (req.nextUrl.searchParams.get("profiles") === "all") return { data: await listProfiles(db) };
    const query = req.nextUrl.searchParams.get("q")?.slice(0, 80) ?? "";
    return { data: await searchHospitals(db, query) };
  });

export const PUT = (req: NextRequest) =>
  staffRequest(req, MT_MANAGER_ROLES, async (auth) => {
    const input = await readBody(req, profileSchema);
    await saveProfile(db, input, auth.userId);
    await writeAuditLog({
      actorUserId: auth.userId, action: "mt_profile_saved", entityType: "hospital", entityId: input.hospitalId,
      ipAddress: clientIp(req), changes: { ready: input.ready },
    });
  });
