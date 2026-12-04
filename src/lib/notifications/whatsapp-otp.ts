/**
 * Sends a sign-in code through Meta's WhatsApp Cloud API directly (no MSG91),
 * using an approved authentication template with a copy-code button
 * (action register A1–A2).
 *
 * Settings, all required except the last two (the sender is off until they exist):
 *   WHATSAPP_PHONE_NUMBER_ID   the Cloud API id of the sending number (+91 91751 92713)
 *   WHATSAPP_ACCESS_TOKEN      a permanent system-user token from Meta Business
 *   WHATSAPP_OTP_TEMPLATE      the approved authentication template's name
 *   WHATSAPP_OTP_LANGUAGE      the template's language code (default "en")
 *   WHATSAPP_GRAPH_VERSION     Graph API version (default "v23.0")
 *
 * Payload as in Meta's copy-code authentication template guide: the code goes
 * in the body and again in the button parameter.
 */
import { AppError } from "@/lib/errors/app-error";

export type WhatsAppCodeSettings = {
  phoneNumberId: string;
  accessToken: string;
  template: string;
  language: string;
  graphVersion: string;
};

export function whatsAppCodeSettings(): WhatsAppCodeSettings | null {
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").replace(/\D/g, "");
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() ?? "";
  const template = process.env.WHATSAPP_OTP_TEMPLATE?.trim() ?? "";
  if (!phoneNumberId || !accessToken || !template) return null;
  return {
    phoneNumberId,
    accessToken,
    template,
    language: process.env.WHATSAPP_OTP_LANGUAGE?.trim() || "en",
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION?.trim() || "v23.0",
  };
}

/** `phone` is in international form; WhatsApp wants the digits only. */
export function whatsAppCodePayload(settings: WhatsAppCodeSettings, phone: string, code: string) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: phone.replace(/\D/g, ""),
    type: "template",
    template: {
      name: settings.template,
      language: { code: settings.language },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        // the copy-code button repeats the code
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  };
}

export function whatsAppSendUrl(settings: WhatsAppCodeSettings): string {
  return `https://graph.facebook.com/${settings.graphVersion}/${settings.phoneNumberId}/messages`;
}

/** ", code 100, subcode 33, type OAuthException, trace abc" from Meta's error reply; numbers and short names only. */
async function metaErrorNumbers(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: { code?: unknown; error_subcode?: unknown; type?: unknown; fbtrace_id?: unknown } } | null;
  const error = body?.error;
  if (!error) return "";
  const safe = (value: unknown) => (typeof value === "number" || (typeof value === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value)) ? String(value) : null);
  const parts = [["code", error.code], ["subcode", error.error_subcode], ["type", error.type], ["trace", error.fbtrace_id]]
    .map(([label, value]) => (safe(value) ? `${label} ${safe(value)}` : null))
    .filter(Boolean);
  return parts.length ? `, ${parts.join(", ")}` : "";
}

export async function sendWhatsAppCode(
  settings: WhatsAppCodeSettings,
  phone: string,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  let response: Response;
  try {
    response = await fetchImpl(whatsAppSendUrl(settings), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.accessToken}` },
      body: JSON.stringify(whatsAppCodePayload(settings, phone, code)),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    response = new Response(null, { status: 503 });
  }
  if (!response.ok) {
    // status and Meta's error numbers only: the reply's text can echo the patient's number
    const detail = await metaErrorNumbers(response);
    console.error(`[whatsapp-otp] Meta refused the code message: HTTP ${response.status}${detail}`);
    throw new AppError(
      "AUTH_CODE_UNAVAILABLE",
      `WhatsApp code send failed (${response.status}${detail})`,
      "We couldn't send the code on WhatsApp. Check WhatsApp is set up on this number, or continue with Google.",
      502,
    );
  }
}
