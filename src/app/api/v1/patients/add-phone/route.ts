/**
 * POST /api/v1/patients/add-phone — a signed-in patient with no phone number adds and confirms one.
 *
 *   { step: "send",   phone }          sends a 6-digit code on WhatsApp to that number
 *   { step: "verify", phone, code }    checks the code and saves the number on the account
 *
 * For patients who signed in with Google, which gives no phone number. Booking needs one so the
 * hospital can reach the patient. The same code service, limits and WhatsApp channel as sign-in.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { AppError, withErrorHandler } from "@/lib/errors/app-error";
import { requirePatientSession } from "@/lib/core/patient-session";
import { patientHasValidPhone, phoneHeldByOther, savePatientPhone } from "@/lib/patient-phone";
import { hashPhone } from "@/lib/security/encryption";
import { sendSignInCode } from "@/lib/sign-in/channel";
import { normalisePhone, verifyCode } from "@/lib/sign-in/codes";

const bodySchema = z.discriminatedUnion("step", [
  z.object({ step: z.literal("send"), phone: z.string().min(6).max(25) }),
  z.object({ step: z.literal("verify"), phone: z.string().min(6).max(25), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }),
]);

const IN_USE = "This number is already used by another EasyHeals account. Use a different number, or sign in with this number instead.";

export const POST = withErrorHandler(async (req: NextRequest) => {
  const { patientId } = await requirePatientSession(req);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    throw new AppError("SYS_UNHANDLED", "Invalid body", parsed.error.issues[0]?.message ?? "Enter a valid phone number", 400);
  }

  const phone = normalisePhone(parsed.data.phone);
  if (!phone) {
    throw new AppError("SYS_UNHANDLED", "Invalid phone", "Enter a valid mobile number, with the country code if it is not an Indian number.", 400);
  }

  if (await patientHasValidPhone(db, patientId)) {
    return NextResponse.json({ ok: true, alreadySet: true });
  }

  const phoneHash = hashPhone(phone);

  if (parsed.data.step === "send") {
    // refuse early, so a code is not sent to a number the account could not use
    if (await phoneHeldByOther(db, patientId, phone)) throw new AppError("SYS_UNHANDLED", "Phone in use", IN_USE, 409);
    await sendSignInCode(db, { phone, phoneHash, purpose: "phone_change" });
    return NextResponse.json({ ok: true });
  }

  await verifyCode(db, { phoneHash, purpose: "phone_change", code: parsed.data.code });
  const saved = await savePatientPhone(db, patientId, phone);
  if (!saved.ok) {
    throw new AppError("SYS_UNHANDLED", "Phone not saved", saved.reason === "in_use" ? IN_USE : "Could not save this number. Please try again.", saved.reason === "in_use" ? 409 : 400);
  }
  return NextResponse.json({ ok: true, requeued: saved.requeued });
});
