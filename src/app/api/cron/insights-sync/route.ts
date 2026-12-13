/**
 * Every day: refresh the last 3 days of Google Analytics and Search Console figures.
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. `?days=N` (1 to 90) runs a larger backfill.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { runInsightsSync } from "@/lib/insights/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  // refuse when the secret is missing, so "Bearer undefined" can never match
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const requested = Number(new URL(req.url).searchParams.get("days") ?? 3);
  const days = Number.isFinite(requested) ? Math.min(Math.max(Math.floor(requested), 1), 90) : 3;
  const results = await runInsightsSync(db, { days });
  return NextResponse.json({ ok: results.every((r) => r.status !== "failed"), results });
}
