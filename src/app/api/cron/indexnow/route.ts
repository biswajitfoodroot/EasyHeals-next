/**
 * Daily: tell IndexNow search engines about the doctor and hospital pages changed in the last 26 hours.
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. Does nothing until INDEXNOW_KEY is set.
 */
import { NextRequest, NextResponse } from "next/server";

import { changedUrls, indexNowKey, submitToIndexNow } from "@/lib/indexnow";
import { listAllSlugs } from "@/lib/profile-data";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  // refuse when the secret is missing, so "Bearer undefined" can never match
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!indexNowKey()) return NextResponse.json({ ok: true, skipped: "INDEXNOW_KEY is not set" });

  const since = new Date(Date.now() - 26 * 60 * 60 * 1000);
  const urls = changedUrls(await listAllSlugs(), since);
  try {
    const status = await submitToIndexNow(urls);
    return NextResponse.json({ ok: true, sent: urls.length, status });
  } catch {
    return NextResponse.json({ ok: false, error: "IndexNow could not be reached" }, { status: 502 });
  }
}
