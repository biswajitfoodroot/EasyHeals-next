/**
 * Where sign-in codes go. SMS is not used (decision of 2 December 2026).
 *
 *  - "whatsapp": the `whatsapp_otp` switch is on and the Meta WhatsApp Cloud API settings exist (no MSG91)
 *  - "dev-log":  local development only; the code is printed in the terminal
 *  - otherwise phone sign-in is unavailable and screens offer Google instead
 */
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { AppError } from "@/lib/errors/app-error";
import { sendWhatsAppCode, whatsAppCodeSettings } from "@/lib/notifications/whatsapp-otp";

import { type CodePurpose, issueCode, retireCode } from "./codes";

export type CodeChannel = "whatsapp" | "dev-log";

export async function codeChannel(): Promise<CodeChannel | null> {
  if (whatsAppCodeSettings() && (await isFeatureEnabled("whatsapp_otp"))) return "whatsapp";
  if (process.env.NODE_ENV === "development") return "dev-log";
  return null;
}

export async function requireCodeChannel(): Promise<CodeChannel> {
  const channel = await codeChannel();
  if (!channel) {
    throw new AppError(
      "AUTH_CODE_UNAVAILABLE",
      "No sign-in code channel is set up",
      "Phone sign-in is not available right now. Please continue with Google.",
      503,
    );
  }
  return channel;
}

/**
 * Picks the channel, stores a new code and delivers it. A code that cannot be
 * delivered is retired straight away. Returns the stored code's id.
 */
export async function sendSignInCode(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  input: { phone: string; phoneHash: string; purpose: CodePurpose; storePhone?: boolean },
): Promise<{ id: string; channel: CodeChannel; expiresAt: Date }> {
  const channel = await requireCodeChannel();
  const issued = await issueCode(db, {
    phoneHash: input.phoneHash,
    purpose: input.purpose,
    channel,
    phone: input.storePhone ? input.phone : undefined,
  });
  try {
    await deliverCode(channel, input.phone, issued.code);
  } catch (error) {
    await retireCode(db, issued.id);
    throw error;
  }
  return { id: issued.id, channel, expiresAt: issued.expiresAt };
}

export async function deliverCode(channel: CodeChannel, phone: string, code: string): Promise<void> {
  if (channel === "whatsapp") {
    const settings = whatsAppCodeSettings();
    if (!settings) throw new AppError("AUTH_CODE_UNAVAILABLE", "WhatsApp settings missing", "Phone sign-in is not available right now.", 503);
    await sendWhatsAppCode(settings, phone, code);
    return;
  }
  // development only: never reached in production
  console.info(`[sign-in] development code for ${phone.slice(0, 4)}…: ${code}`);
}
