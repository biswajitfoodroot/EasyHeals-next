/**
 * Proof that a visitor controls the WhatsApp number on an enquiry. A code is sent by WhatsApp and checked
 * with the shared sign-in code service; a correct code earns a short-lived signed token bound to that number.
 * The enquiry and file upload accept only that token, so nothing reaches the CRM from an unchecked number.
 * The token carries no personal data: an expiry and a signature over the phone hash.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";

export const MT_VERIFY_TTL_MS = 60 * 60 * 1000;

function sign(phoneHash: string, expires: number): string {
  const secret = env.ENCRYPTION_KEY;
  if (!secret) throw new Error("ENCRYPTION_KEY is not set");
  return createHmac("sha256", secret).update(`mt-verify:${phoneHash}:${expires}`).digest("base64url");
}

export function issueVerifyToken(phoneHash: string, now = Date.now()): string {
  const expires = now + MT_VERIFY_TTL_MS;
  return `${expires}.${sign(phoneHash, expires)}`;
}

export function checkVerifyToken(token: string | undefined, phoneHash: string, now = Date.now()): boolean {
  if (!token) return false;
  const [expiresText, signature] = token.split(".");
  const expires = Number(expiresText);
  if (!signature || !Number.isFinite(expires) || expires < now) return false;
  try {
    const expected = Buffer.from(sign(phoneHash, expires));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  } catch {
    return false;
  }
}
