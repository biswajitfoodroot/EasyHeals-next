/**
 * Who may use onboarding. Owner, admin and manager see every hospital; an advisor sees and edits
 * only the hospitals assigned to them. Checked on the server for every request.
 */
import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { hospitalOutreach } from "@/db/onboarding-schema";
import { requireAuth, type AuthContext } from "@/lib/auth";
import { ensureRole } from "@/lib/rbac";

export const SEE_ALL = ["owner", "admin", "admin_manager"];

export type Access = { auth: AuthContext; seesAll: boolean };

export async function onboardingAccess(req: NextRequest): Promise<Access | NextResponse> {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin", "admin_manager", "advisor"]);
  if (forbidden) return forbidden;
  return { auth, seesAll: SEE_ALL.includes(auth.role) };
}

/** A 403 unless this person may work on this hospital. */
export async function refuseUnlessTheirs(access: Access, hospitalId: string): Promise<NextResponse | null> {
  if (access.seesAll) return null;
  const [mine] = await db
    .select({ id: hospitalOutreach.hospitalId })
    .from(hospitalOutreach)
    .where(and(eq(hospitalOutreach.hospitalId, hospitalId), eq(hospitalOutreach.advisorUserId, access.auth.userId)))
    .limit(1);
  return mine ? null : NextResponse.json({ error: "This hospital is not assigned to you", code: "RBAC_FORBIDDEN" }, { status: 403 });
}
