/**
 * Once a day: retry hospital sends that failed, copy CRM booking contacts, and note disagreements.
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. See lib/onboarding/crm-sync.ts.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { mtCrmQueueEnabled, mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { runCrmCheck } from "@/lib/onboarding/crm-sync";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  // refuse when the secret is missing, so "Bearer undefined" can never match
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // only the live site talks to the live CRM
  if (!mtCrmQueueEnabled()) return NextResponse.json({ ok: true, skipped: "only the live site checks the CRM" });
  const settings = mtCrmSettings();
  if (!settings) return NextResponse.json({ ok: true, skipped: "CRM connection is not set up" });

  try {
    return NextResponse.json({ ok: true, ...(await runCrmCheck(db, createCrmClient(settings))) });
  } catch (error) {
    console.error(`[hospital-crm-sync] ${error instanceof Error ? error.message : "failed"}`);
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
