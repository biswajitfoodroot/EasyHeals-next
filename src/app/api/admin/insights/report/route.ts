/**
 * GET /api/admin/insights/report?days=7|28|90: the owner/admin marketing and analytics report.
 * Reads only our own stored figures; never calls Google. Aggregates only, no personal data.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { requireAuth } from "@/lib/auth";
import { withErrorHandler } from "@/lib/errors/app-error";
import { buildReport } from "@/lib/insights/report";
import { ensureRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof Response) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const requested = Number(new URL(req.url).searchParams.get("days") ?? 7);
  const days = [7, 28, 90].includes(requested) ? requested : 7;
  return NextResponse.json(await buildReport(db, { days }), { headers: { "Cache-Control": "no-store" } });
});
