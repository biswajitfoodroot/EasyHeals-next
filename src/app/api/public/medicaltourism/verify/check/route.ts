import type { NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { AppError } from "@/lib/errors/app-error";
import { normaliseMtPhone } from "@/lib/medical-tourism/options";
import { publicPost } from "@/lib/medical-tourism/server/http";
import { issueVerifyToken } from "@/lib/medical-tourism/server/phone-verify";
import { hashPhone } from "@/lib/security/encryption";
import { rateLimitResponse } from "@/lib/security/rate-limit";
import { verifyCode } from "@/lib/sign-in/codes";

const schema = z.object({ phone: z.string().max(30), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

/** Checks the WhatsApp code; a correct one returns a token the enquiry and upload accept for an hour. */
export const POST = async (req: NextRequest) => {
  const limited = await rateLimitResponse(req, "mt_verify_check", 30, 600);
  if (limited) return limited;
  return publicPost(req, schema, async (input) => {
    const phone = normaliseMtPhone(input.phone);
    if (!phone) throw new AppError("VALIDATION_ERROR", "Bad phone", "Enter an international number with country code.", 400);
    const phoneHash = hashPhone(phone);
    await verifyCode(db, { phoneHash, purpose: "mt_enquiry", code: input.code });
    return { token: issueVerifyToken(phoneHash) };
  });
};
