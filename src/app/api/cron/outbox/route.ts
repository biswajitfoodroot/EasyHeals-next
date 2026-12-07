/**
 * Every 5 minutes: send website appointment and callback requests to the CRM as leads.
 * Vercel sends `Authorization: Bearer $CRON_SECRET`.
 *
 * This replaced a call to a CRM-side processor that was never set up (the website and the CRM have
 * separate databases), so requests queued in outbox_events were never delivered. See
 * lib/crm/domestic-delivery.ts.
 *
 * Settings: the same CRM connection as Medical Tourism (MT_CRM_URL, MT_CRM_EMAIL, MT_CRM_PASSWORD).
 * Optional: DOMESTIC_CRM_BACKFILL_DAYS (default 45), how far back a waiting request may be and still be sent.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { runDomesticCrmCycle } from "@/lib/crm/domestic-delivery";
import { mtCrmQueueEnabled, mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  // refuse when the secret is missing, so "Bearer undefined" can never match
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // only the live site sends: previews and local runs use the live database but must never create CRM leads
  if (!mtCrmQueueEnabled()) return NextResponse.json({ ok: true, skipped: "only the live site sends to the CRM" });
  const settings = mtCrmSettings();
  if (!settings) return NextResponse.json({ ok: true, skipped: "CRM connection is not set up" });

  const days = Number(process.env.DOMESTIC_CRM_BACKFILL_DAYS);
  try {
    const result = await runDomesticCrmCycle(db, createCrmClient(settings), { backfillDays: Number.isFinite(days) && days > 0 ? days : 45 });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[crm-intake] cycle failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "The CRM delivery run failed" }, { status: 500 });
  }
}
