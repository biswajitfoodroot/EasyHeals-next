/**
 * GET /api/admin/insights/health: is the Google connection (GA4 and Search Console) working?
 *
 * Owner and admin only. Returns counts and yes/no answers: no secrets, no report content.
 * Open it in the browser while signed in to the admin area.
 */

import { NextRequest, NextResponse } from "next/server";

import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { withErrorHandler } from "@/lib/errors/app-error";
import { checkGoogleConnection } from "@/lib/insights/google";
import { ensureRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof Response) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const google = await checkGoogleConnection();

  await writeAuditLog({
    actorUserId: auth.userId,
    action: "admin.insights.health_check",
    entityType: "insights",
    changes: { configured: google.configured, ga4Ok: google.ga4?.ok ?? null, searchConsoleOk: google.searchConsole?.ok ?? null },
  });

  return NextResponse.json({ checkedAt: new Date().toISOString(), google }, { headers: { "Cache-Control": "no-store" } });
});
