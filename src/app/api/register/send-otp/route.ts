/**
 * POST /api/register/send-otp — hospital sign-up ("List Hospital Free").
 *
 * Sends a sign-up code on WhatsApp through the shared code service (no SMS).
 * When no WhatsApp channel is set up it says so with a 503 instead of
 * pretending a code was sent.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { AppError } from "@/lib/errors/app-error";
import { hashPhone } from "@/lib/security/encryption";
import { sendSignInCode } from "@/lib/sign-in/channel";

const requestSchema = z.object({
  phone: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .refine((value) => /^[6-9]\d{9}$/.test(value), "Invalid Indian mobile number"),
});

export async function POST(req: NextRequest) {
  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid phone", details: parsed.error.flatten() }, { status: 400 });
  }

  const phone = `+91${parsed.data.phone}`;
  try {
    const sent = await sendSignInCode(db, { phone, phoneHash: hashPhone(phone), purpose: "hospital_signup" });
    return NextResponse.json({ sent: true, otpId: sent.id, mode: sent.channel });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.userMessage, code: error.code }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "Could not send the code. Please try again." }, { status: 500 });
  }
}
