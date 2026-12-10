/**
 * GET  /api/admin/onboarding/crm — hospitals not yet linked to the CRM, with suggested matches (item 40),
 *                                  and linked hospitals where the two records disagree (item 41)
 * POST /api/admin/onboarding/crm — { action: "confirm" | "reject", hospitalId, crmId }
 *                                  { action: "send", hospitalId }   create or link in the CRM
 *                                  { action: "check" }              run the daily check now
 * Owner and admin only: this writes to the CRM.
 */
import { eq, isNotNull } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { hospitalCrmSync } from "@/db/onboarding-schema";
import { hospitals } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { withErrorHandler } from "@/lib/errors/app-error";
import { mtCrmQueueEnabled, mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient, CrmError } from "@/lib/medical-tourism/server/crm-client";
import { OnboardingError } from "@/lib/onboarding/actions";
import { confirmMatch, loadUnlinked, rejectMatch, runCrmCheck, sendHospitalToCrm } from "@/lib/onboarding/crm-sync";
import { ensureRole } from "@/lib/rbac";

export const maxDuration = 60;

async function guard(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  return ensureRole(auth.role, ["owner", "admin"]) ?? auth;
}

/** The CRM client, or why there is none here. Only the live site talks to the live CRM. */
function crmOrReason() {
  const settings = mtCrmSettings();
  if (!settings) return "The CRM connection is not set up here.";
  if (!mtCrmQueueEnabled()) return "CRM matching works only on the live site.";
  return createCrmClient(settings);
}

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const crm = crmOrReason();
  if (typeof crm === "string") return NextResponse.json({ error: crm }, { status: 503 });

  const mismatches = await db
    .select({ hospitalId: hospitalCrmSync.hospitalId, name: hospitals.name, mismatch: hospitalCrmSync.mismatch, checkedAt: hospitalCrmSync.checkedAt })
    .from(hospitalCrmSync)
    .innerJoin(hospitals, eq(hospitals.id, hospitalCrmSync.hospitalId))
    .where(isNotNull(hospitalCrmSync.mismatch))
    .limit(100);
  try {
    const { rows, linked, total } = await loadUnlinked(db, crm);
    return NextResponse.json({ data: rows.slice(0, 100), remaining: rows.length, linked, total, mismatches });
  } catch (error) {
    if (error instanceof CrmError) return NextResponse.json({ error: error.message }, { status: 502 });
    throw error;
  }
});

const id = z.string().min(1).max(64);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), hospitalId: id, crmId: id }),
  z.object({ action: z.literal("reject"), hospitalId: id, crmId: id }),
  z.object({ action: z.literal("send"), hospitalId: id }),
  z.object({ action: z.literal("check") }),
]);

export const POST = withErrorHandler(async (req: NextRequest) => {
  const auth = await guard(req);
  if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const body = parsed.data;

  try {
    let message = "Saved.";
    if (body.action === "confirm") await confirmMatch(db, body.hospitalId, body.crmId, auth.userId);
    else if (body.action === "reject") await rejectMatch(db, body.hospitalId, body.crmId, auth.userId);
    else {
      const crm = crmOrReason();
      if (typeof crm === "string") return NextResponse.json({ error: crm }, { status: 503 });
      if (body.action === "send") {
        const result = await sendHospitalToCrm(db, crm, body.hospitalId, auth.userId);
        if (!result.ok) return NextResponse.json({ error: result.message }, { status: 502 });
        message = result.message;
      } else {
        const result = await runCrmCheck(db, crm);
        message = `Checked ${result.checked} linked hospitals; ${result.mismatched} need a look.`;
      }
    }
    await writeAuditLog({ actorUserId: auth.userId, action: `hospital_crm_${body.action}`, entityType: "hospital", entityId: "hospitalId" in body ? body.hospitalId : undefined, changes: "crmId" in body ? { crmId: body.crmId } : undefined });
    return NextResponse.json({ ok: true, message });
  } catch (error) {
    if (error instanceof OnboardingError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof CrmError) return NextResponse.json({ error: error.message }, { status: 502 });
    throw error;
  }
});
