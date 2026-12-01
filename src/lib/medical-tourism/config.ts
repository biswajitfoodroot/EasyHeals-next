/** Server-side settings for the medical tourism module. All are optional. */

/** Public address used for canonical links and share previews. */
export const MT_SITE_URL = process.env.MT_SITE_URL || "https://www.easyheals.com";

/** WhatsApp number in international form, digits only. Interim number confirmed on 30 November 2026. */
export const MT_WHATSAPP_NUMBER = (process.env.MT_WHATSAPP_NUMBER ?? "919175576299").replace(/\D/g, "");

/**
 * Design review mode: shows the design's sample hospitals and lets unpublished
 * languages be opened to check layout. Never works in production.
 */
export const MT_PREVIEW = process.env.MT_PREVIEW === "1" && process.env.VERCEL_ENV !== "production";

/** CRM address and the user the website signs in as; null until all three are set. */
export function mtCrmSettings() {
  const url = (process.env.MT_CRM_URL ?? "").trim().replace(/\/+$/, "");
  const email = (process.env.MT_CRM_EMAIL ?? "").trim();
  const password = process.env.MT_CRM_PASSWORD ?? "";
  // patient details travel here, so only an encrypted address or this machine is accepted
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(url) || !email || !password) return null;
  return { url, email, password };
}

/**
 * Whether a new enquiry joins the CRM queue. Only the live site queues, so that
 * test entries from previews and local runs never reach the CRM.
 * MT_CRM_QUEUE=1 turns it on for a test.
 */
export const mtCrmQueueEnabled = () => process.env.VERCEL_ENV === "production" || process.env.MT_CRM_QUEUE === "1";

export const MT_VISA_PORTAL_URL = "https://indianvisaonline.gov.in/evisa/";
