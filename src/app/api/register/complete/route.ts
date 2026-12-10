/**
 * Switched off on 10 December 2026.
 *
 * The old phone-code sign-up signed the caller in to whichever account matched the email they
 * typed, and could claim any hospital, after proving only that they held some phone. No screen
 * used it. Hospital sign-up is /api/register/create (Google sign-in, then staff approval).
 */
import { NextResponse } from "next/server";

export function POST() {
  return NextResponse.json({ error: "This sign-up method is no longer available. Use “List Hospital Free”." }, { status: 410 });
}
