/**
 * One-time sign-in codes for every purpose: patient sign-in, phone change and
 * hospital sign-up (action register A2–A4).
 *
 * - 6 digits from a secure generator, stored only as a bcrypt hash
 * - valid 10 minutes; 5 wrong tries retire the code
 * - at most 3 codes per number and purpose in 10 minutes, counted in the
 *   database so the limit holds without Redis
 * - the code itself is never logged or returned
 */
import { and, count, desc, eq, gte, isNull } from "drizzle-orm";

import { otpVerifications } from "@/db/schema";
import { AppError } from "@/lib/errors/app-error";
import { generateOTP, hashOTP, verifyOTP } from "@/lib/security/otp";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type CodePurpose = "patient_login" | "phone_change" | "hospital_signup" | "mt_enquiry";

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_WRONG_CODES = 5;
export const MAX_SENDS = 3;
export const SEND_WINDOW_MS = 10 * 60 * 1000;

/**
 * A phone number in international form, "+" and digits, or null.
 * A 10-digit Indian mobile typed without a code becomes +91.
 */
export function normalisePhone(input: string): string | null {
  const digits = input.replace(/[\s().-]/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  const withPlus = digits.startsWith("00") ? `+${digits.slice(2)}` : digits;
  return /^\+[1-9]\d{6,14}$/.test(withPlus) ? withPlus : null;
}

/**
 * Stores a new code and returns it for delivery. Earlier unused codes for the
 * same number and purpose stop working.
 */
export async function issueCode(
  db: Db,
  input: { phoneHash: string; purpose: CodePurpose; channel: string; phone?: string },
  now = new Date(),
): Promise<{ id: string; code: string; expiresAt: Date }> {
  const [recent] = await db
    .select({ n: count() })
    .from(otpVerifications)
    .where(and(
      eq(otpVerifications.phoneHash, input.phoneHash),
      eq(otpVerifications.purpose, input.purpose),
      gte(otpVerifications.createdAt, new Date(now.getTime() - SEND_WINDOW_MS)),
    ));
  if ((recent?.n ?? 0) >= MAX_SENDS) {
    throw new AppError("RATE_OTP_FLOOD", "Code send limit reached", "Too many codes requested. Please wait 10 minutes.", 429);
  }

  await db
    .update(otpVerifications)
    .set({ usedAt: now })
    .where(and(
      eq(otpVerifications.phoneHash, input.phoneHash),
      eq(otpVerifications.purpose, input.purpose),
      isNull(otpVerifications.usedAt),
    ));

  const code = generateOTP();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
  const [row] = await db
    .insert(otpVerifications)
    .values({
      phoneHash: input.phoneHash,
      phone: input.phone ?? null,
      otpHash: await hashOTP(code),
      expiresAt,
      channel: input.channel,
      purpose: input.purpose,
      attempts: 0,
      createdAt: now,
    })
    .returning({ id: otpVerifications.id });
  return { id: row.id, code, expiresAt };
}

/** Retires a code that could not be delivered. */
export async function retireCode(db: Db, id: string, now = new Date()): Promise<void> {
  await db.update(otpVerifications).set({ usedAt: now }).where(eq(otpVerifications.id, id));
}

/** Checks a code against the latest one for the number and purpose; a correct code is used up. */
export async function verifyCode(
  db: Db,
  input: { phoneHash: string; purpose: CodePurpose; code: string },
  now = new Date(),
): Promise<void> {
  const [record] = await db
    .select()
    .from(otpVerifications)
    .where(and(eq(otpVerifications.phoneHash, input.phoneHash), eq(otpVerifications.purpose, input.purpose)))
    .orderBy(desc(otpVerifications.createdAt))
    .limit(1);

  if (!record || record.usedAt || now > record.expiresAt) {
    throw new AppError("AUTH_OTP_EXPIRED", "No usable code", "This code has expired. Please request a new one.", 401);
  }

  if (await verifyOTP(input.code, record.otpHash)) {
    await db.update(otpVerifications).set({ usedAt: now }).where(eq(otpVerifications.id, record.id));
    return;
  }

  // counted in the database, so parallel guesses cannot skip the limit
  const [updated] = await db
    .update(otpVerifications)
    .set({ attempts: record.attempts + 1 })
    .where(and(eq(otpVerifications.id, record.id), eq(otpVerifications.attempts, record.attempts)))
    .returning({ attempts: otpVerifications.attempts });
  const attempts = updated?.attempts ?? MAX_WRONG_CODES;
  const left = MAX_WRONG_CODES - attempts;
  if (left <= 0) {
    await db.update(otpVerifications).set({ usedAt: now }).where(eq(otpVerifications.id, record.id));
    throw new AppError("RATE_OTP_FLOOD", "Too many wrong codes", "Too many tries. Please request a new code.", 429);
  }
  throw new AppError(
    "AUTH_INVALID_TOKEN",
    "Wrong code",
    `That code didn't match. ${left} ${left === 1 ? "try" : "tries"} left.`,
    401,
    { triesLeft: left },
  );
}
