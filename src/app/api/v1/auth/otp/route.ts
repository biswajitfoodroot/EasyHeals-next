/**
 * OTP Authentication Routes (Task 3.3)
 *
 * POST /api/v1/auth/otp/send   → sends a sign-in code on WhatsApp (no SMS)
 * POST /api/v1/auth/otp/verify → checks the code, creates or finds the patient, starts a session
 *
 * Limits (lib/sign-in/codes.ts, stored in the database): 3 codes per number
 * per 10 minutes; 5 wrong tries retire a code. With no WhatsApp channel set up,
 * send answers 503 and screens offer Google sign-in instead.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { patients } from "@/db/schema";
import { AppError, withErrorHandler } from "@/lib/errors/app-error";
import { hashPhone, encryptPhone } from "@/lib/security/encryption";
import { createPatientSession } from "@/lib/core/patient-session";
import { normalisePhone, verifyCode } from "@/lib/sign-in/codes";
import { sendSignInCode } from "@/lib/sign-in/channel";
import { rateLimitResponse } from "@/lib/security/rate-limit";

// ── Schemas ──────────────────────────────────────────────────────────────────

const sendSchema = z.object({
  phone: z.string().min(8).max(24),
  lang: z.string().max(8).optional(),
});

const verifySchema = z.object({
  phone: z.string().min(8).max(24),
  otp: z.string().length(6).regex(/^\d{6}$/),
  city: z.string().optional(),
});

function phoneOrError(input: string): string {
  const phone = normalisePhone(input);
  if (!phone) {
    throw new AppError("SYS_UNHANDLED", "Invalid phone", "Enter your number with its country code, for example +91 98765 43210.", 400);
  }
  return phone;
}

// ── POST /api/v1/auth/otp/send ────────────────────────────────────────────────
// Codes go on WhatsApp (no SMS); limits and storage live in lib/sign-in/codes.

async function handleSend(req: NextRequest): Promise<Response> {
  // one address may not try many numbers (the per-number limit lives in lib/sign-in/codes)
  const limited = await rateLimitResponse(req, "otp_send", 10, 600);
  if (limited) return limited;
  const payload = await req.json().catch(() => null);
  const parsed = sendSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError("SYS_UNHANDLED", "Validation error", "Enter your number with its country code.", 400);
  }

  const phone = phoneOrError(parsed.data.phone);
  const sent = await sendSignInCode(db, { phone, phoneHash: hashPhone(phone), purpose: "patient_login" });

  return NextResponse.json({
    message: "Code sent",
    channel: sent.channel,
    expiresAt: sent.expiresAt.toISOString(),
  });
}

// ── POST /api/v1/auth/otp/verify ──────────────────────────────────────────────

async function handleVerify(req: NextRequest): Promise<Response> {
  const limited = await rateLimitResponse(req, "otp_verify", 30, 600);
  if (limited) return limited;
  const payload = await req.json().catch(() => null);
  const parsed = verifySchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError("SYS_UNHANDLED", "Validation error", "Enter the 6-digit code.", 400);
  }

  const { otp, city } = parsed.data;
  const phone = phoneOrError(parsed.data.phone);
  const phoneHash = hashPhone(phone);

  await verifyCode(db, { phoneHash, purpose: "patient_login", code: otp });

  // Patients who signed up before numbers were normalised were stored under the
  // number exactly as typed; find them that way once and move them to the new form.
  const legacyHash = hashPhone(parsed.data.phone);
  if (legacyHash !== phoneHash) {
    const [current] = await db.select({ id: patients.id }).from(patients).where(eq(patients.phoneHash, phoneHash)).limit(1);
    if (!current) {
      const [legacy] = await db.select({ id: patients.id }).from(patients).where(eq(patients.phoneHash, legacyHash)).limit(1);
      if (legacy) await db.update(patients).set({ phoneHash }).where(eq(patients.id, legacy.id));
    }
  }

  // Find or create patient by phone hash
  const existingPatients = await db
    .select({ id: patients.id, deletedAt: patients.deletedAt })
    .from(patients)
    .where(eq(patients.phoneHash, phoneHash))
    .limit(1);

  let patientId: string;

  if (existingPatients.length > 0) {
    const existing = existingPatients[0];
    if (existing.deletedAt) {
      throw new AppError("AUTH_FORBIDDEN", "Account deleted", "This account has been deleted. Please contact support.", 403);
    }
    patientId = existing.id;
    // Update city if provided
    if (city) {
      await db.update(patients).set({ city }).where(eq(patients.id, patientId));
    }
  } else {
    const [newPatient] = await db
      .insert(patients)
      .values({ phoneHash, city: city ?? null })
      .returning({ id: patients.id });
    patientId = newPatient.id;
  }

  // P2 — encrypt phone for WA delivery; store in patients table (one-time write)
  let phoneEncrypted: string | null = null;
  try {
    phoneEncrypted = encryptPhone(phone);
    await db
      .update(patients)
      .set({ phoneEncrypted })
      .where(eq(patients.id, patientId));
  } catch {
    // Non-fatal — ENCRYPTION_KEY may not be set in local dev; WA delivery will be skipped
    phoneEncrypted = null;
  }

  // Create patient session (Redis if configured, SQLite DB fallback for local dev)
  const response = NextResponse.json({
    patientId,
    message: "Phone verified successfully",
  });

  await createPatientSession(
    {
      patientId,
      phoneHash,
      phoneEncrypted,
      city: city ?? null,
      lang: "en",
      consentPurposes: [],
    },
    response,
  );

  return response;
}

// ── Route handler dispatchers ─────────────────────────────────────────────────

export const POST = withErrorHandler(async (req: NextRequest) => {
  // Distinguish send vs verify by URL path suffix
  const url = new URL(req.url);
  const path = url.pathname;

  if (path.endsWith("/send")) return handleSend(req);
  if (path.endsWith("/verify")) return handleVerify(req);

  throw new AppError("SYS_UNHANDLED", "Unknown OTP action", "Unknown OTP action", 404);
});
