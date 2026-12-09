/**
 * Rate limits for public endpoints (plan items 21 and 26).
 *
 * One counter per caller and bucket in a fixed window. Callers are told apart by IP (hashed, so no raw
 * address is stored in Redis keys). Without Redis nothing is limited: a patient is never blocked by an
 * outage of the limiter.
 */
import { createHash } from "crypto";
import { NextResponse, type NextRequest } from "next/server";

import { redisIncr } from "@/lib/core/redis";

type Increment = (key: string, ttlSeconds: number) => Promise<number | null>;

export function callerId(req: Pick<NextRequest, "headers">): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

/** True when this caller has used up `limit` requests in the current window. */
export async function isRateLimited(
  caller: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
  increment: Increment = redisIncr,
): Promise<boolean> {
  const count = await increment(`rl:${bucket}:${caller}`, windowSeconds);
  return count !== null && count > limit;
}

/** A 429 response when the caller is over the limit, otherwise null. */
export async function rateLimitResponse(req: NextRequest, bucket: string, limit: number, windowSeconds: number): Promise<NextResponse | null> {
  if (!(await isRateLimited(callerId(req), bucket, limit, windowSeconds))) return null;
  return NextResponse.json(
    { error: "Too many requests. Please wait a moment and try again." },
    { status: 429, headers: { "Retry-After": String(windowSeconds) } },
  );
}
