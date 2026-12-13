/**
 * POST /api/public/not-found { path, referrer }: counts one visitor who landed on a missing page.
 * Stores only the address without its query, the referring website's host, and a visitor class: no
 * personal data. Rate-limited per caller; always answers 204 so the page never waits on it.
 */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { classifyUserAgent, cleanMissingPath, cleanReferrerHost } from "@/lib/insights/not-found";
import { countNotFound, istDay } from "@/lib/insights/store";
import { rateLimitResponse } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const limited = await rateLimitResponse(req, "not_found_log", 30, 60);
  if (limited) return limited;
  try {
    const body = (await req.json().catch(() => null)) as { path?: unknown; referrer?: unknown } | null;
    const path = cleanMissingPath(body?.path);
    if (path) {
      await countNotFound(db, {
        day: istDay(new Date()),
        path,
        referrerHost: cleanReferrerHost(body?.referrer, req.headers.get("host") ?? ""),
        uaClass: classifyUserAgent(req.headers.get("user-agent")),
      });
    }
  } catch {
    // logging a 404 must never cause one
  }
  return new NextResponse(null, { status: 204 });
}
