/**
 * Site events sent to Google Analytics through the Google tag. A fixed list of event names and
 * parameter names: free text, names, phone numbers and health details can never go through here.
 * Does nothing on pages where the tag is not loaded (staff and patient areas) or is blocked.
 */

export const SITE_EVENTS = [
  "mt_cta_click",
  "mt_enquiry_open",
  "mt_enquiry_step",
  "mt_enquiry_submit",
  "guest_enquiry_open",
  "guest_enquiry_submit",
  "guest_whatsapp_click",
  "mt_language_switch",
  "ask_search_submit",
  "ask_login_gate_shown",
  "ask_login_click",
  "page_not_found",
] as const;

export type SiteEvent = (typeof SITE_EVENTS)[number];

/** The only parameter names allowed, with short fixed values such as "visa" or "bn". */
const PARAM_KEYS = ["dialog", "step", "language", "button"] as const;
type ParamKey = (typeof PARAM_KEYS)[number];

/** Keeps only allowed names and short plain values. Exported for tests. */
export function safeEventParams(params: Partial<Record<ParamKey, string | number>> | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const key of PARAM_KEYS) {
    const value = params?.[key];
    if (typeof value === "number") out[key] = value;
    else if (typeof value === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(value)) out[key] = value;
  }
  return out;
}

export function trackSiteEvent(name: SiteEvent, params?: Partial<Record<ParamKey, string | number>>): void {
  if (typeof window === "undefined" || !SITE_EVENTS.includes(name)) return;
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  try {
    gtag?.("event", name, safeEventParams(params));
  } catch {
    // measuring must never break a page
  }
}
