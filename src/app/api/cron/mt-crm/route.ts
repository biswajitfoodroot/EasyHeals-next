/**
 * Every 5 minutes: send enquiries still waiting for the CRM, then read back the
 * progress of those already sent. Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { mtCrmSettings } from "@/lib/medical-tourism/config";
import { createCrmClient } from "@/lib/medical-tourism/server/crm-client";
import { runCrmCycle } from "@/lib/medical-tourism/server/crm-delivery";
import { errorResponse } from "@/lib/medical-tourism/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  // refuse when the secret is missing, so "Bearer undefined" can never match
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const settings = mtCrmSettings();
  if (!settings) return NextResponse.json({ ok: true, skipped: "CRM connection is not set up" });

  try {
    return NextResponse.json({ ok: true, ...(await runCrmCycle(db, createCrmClient(settings))) });
  } catch (error) {
    return errorResponse(error);
  }
}
