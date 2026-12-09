import type { NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { AppError } from "@/lib/errors/app-error";
import { normaliseMtPhone } from "@/lib/medical-tourism/options";
import { publicPost } from "@/lib/medical-tourism/server/http";
import { hashPhone } from "@/lib/security/encryption";
import { rateLimitResponse } from "@/lib/security/rate-limit";
import { sendSignInCode } from "@/lib/sign-in/channel";

const schema = z.object({ phone: z.string().max(30) });

/** Sends a 6-digit code to the patient's WhatsApp so the enquiry can be confirmed. */
export const POST = async (req: NextRequest) => {
  const limited = await rateLimitResponse(req, "mt_verify_send", 10, 600);
  if (limited) return limited;
  return publicPost(req, schema, async (input) => {
    const phone = normaliseMtPhone(input.phone);
    if (!phone) throw new AppError("VALIDATION_ERROR", "Bad phone", "Enter an international number with country code.", 400);
    try {
      const sent = await sendSignInCode(db, { phone, phoneHash: hashPhone(phone), purpose: "mt_enquiry" });
      return { sent: true, expiresAt: sent.expiresAt.toISOString() };
    } catch (error) {
      if (error instanceof AppError && error.code === "AUTH_CODE_UNAVAILABLE") {
        throw new AppError(error.code, error.message, "WhatsApp confirmation is unavailable right now. Please message us on WhatsApp instead.", 503);
      }
      throw error;
    }
  });
};
