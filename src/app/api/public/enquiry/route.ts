/** POST /api/public/enquiry — the enquiry form for patients in India. No account needed. */
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { createDomesticEnquiry, enquirySchema } from "@/lib/domestic-enquiry";
import { MT_WHATSAPP_NUMBER } from "@/lib/medical-tourism/config";
import { callerId, rateLimitResponse } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  const limited = await rateLimitResponse(req, "domestic_enquiry", 5, 3600);
  if (limited) return limited;

  const parsed = enquirySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  // a script filled the hidden box: answer as if it worked and keep nothing
  if (parsed.data.website) return NextResponse.json({ data: { ref: "CB-received" } }, { status: 201 });

  try {
    return NextResponse.json({ data: { ...(await createDomesticEnquiry(db, parsed.data, callerId(req))), whatsapp: MT_WHATSAPP_NUMBER } }, { status: 201 });
  } catch (error) {
    // the message only: the request holds patient details
    console.error(`[enquiry] could not save: ${error instanceof Error ? error.name : "unknown"}`);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
