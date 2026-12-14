/**
 * The CRM's "Refresh" button lands here: pull from Google and send the CRM a fresh copy.
 * Protected by the shared MARKETING_PUSH_KEY. Answers at once and works in the background,
 * because a 90 day pull takes about a minute.
 */
import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { pushKeyMatches, syncAndPush } from "@/lib/insights/crm-push";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.object({ days: z.number().int().min(1).max(90).default(3) });

export async function POST(req: NextRequest) {
  if (!pushKeyMatches(req.headers.get("x-internal-key"), process.env.MARKETING_PUSH_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { days } = parsed.data;
  after(async () => {
    try {
      await syncAndPush(db, { days });
    } catch {
      // each pull is logged in mk_sync_runs; nothing more to do here
    }
  });
  return NextResponse.json({ started: true, days }, { status: 202 });
}
