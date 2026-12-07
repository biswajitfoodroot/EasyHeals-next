import { NextResponse } from "next/server";

/**
 * The visitor's country, as the hosting network sees it (two letters, or null).
 * Used only to decide whether to point a visitor outside India to Medical Tourism.
 * Nothing is stored and no address is returned.
 */
export function GET(request: Request) {
  const raw = request.headers.get("x-vercel-ip-country")?.trim().toUpperCase() ?? "";
  return NextResponse.json(
    { country: /^[A-Z]{2}$/.test(raw) ? raw : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
