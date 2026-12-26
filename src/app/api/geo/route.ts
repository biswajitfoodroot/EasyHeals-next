import { NextResponse } from "next/server";

import { MT_WHATSAPP_NUMBER } from "@/lib/medical-tourism/config";

/**
 * The visitor's country, as the hosting network sees it (two letters, or null).
 * Used only to decide whether to point a visitor outside India to Medical Tourism, and to give the
 * EasyHeals WhatsApp number to the buttons that open a chat.
 * Nothing is stored and no address is returned.
 */
export function GET(request: Request) {
  const raw = request.headers.get("x-vercel-ip-country")?.trim().toUpperCase() ?? "";
  return NextResponse.json(
    { country: /^[A-Z]{2}$/.test(raw) ? raw : null, whatsapp: MT_WHATSAPP_NUMBER },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
