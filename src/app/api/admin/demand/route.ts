/**
 * GET /api/admin/demand            — the monthly demand report as JSON
 * GET /api/admin/demand?format=csv — the same as a CSV file
 *
 * Plan item 20. Owner and admin only. Counts of speciality and city only, never patients' words.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { requireAuth } from "@/lib/auth";
import { buildDemandReport, demandCsv, loadDemandCounts } from "@/lib/demand-report";
import { withErrorHandler } from "@/lib/errors/app-error";
import { loadLandingIndex } from "@/lib/landing";
import { ensureRole } from "@/lib/rbac";

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const [{ current, previous }, landing] = await Promise.all([loadDemandCounts(db), loadLandingIndex(db)]);
  const rows = buildDemandReport(current, previous, landing);

  if (new URL(req.url).searchParams.get("format") === "csv") {
    return new NextResponse(demandCsv(rows), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="demand-report.csv"' },
    });
  }
  return NextResponse.json({ data: rows });
});
