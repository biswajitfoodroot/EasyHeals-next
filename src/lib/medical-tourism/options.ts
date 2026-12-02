/** Fixed choices shared by the pages, the APIs and the admin screen. */

export const MT_COUNTRY_IDS = ["bangladesh", "nigeria", "kenya", "iraq", "oman", "united-kingdom", "other"] as const;

export const MT_TREATMENT_IDS = ["cardiac", "cancer", "orthopaedics", "neuro-spine", "transplant", "fertility", "other", "not-sure"] as const;

/** Hospital-led assessment and approvals: no price ranges are shown for these. */
export const MT_RESTRICTED_TREATMENTS: readonly string[] = ["transplant", "fertility"];

export const MT_CHANNELS = ["whatsapp", "callback", "email"] as const;

export const MT_NEED_IDS = ["interpreter", "food", "prayer", "female-clinician", "family"] as const;

export const MT_STATUSES = ["new", "contacted", "qualified", "closed", "spam"] as const;

/** Spellings of one city found in the hospital directory, merged so the city shows once. */
export const MT_CITIES: Record<string, readonly string[]> = {
  Delhi: ["delhi", "new delhi"],
  Mumbai: ["mumbai"],
  Chennai: ["chennai"],
  Bangalore: ["bangalore", "bengaluru"],
  Hyderabad: ["hyderabad"],
  Kolkata: ["kolkata"],
};

/**
 * How a hospital's city is shown. Known spellings are merged (Bengaluru, Bangalore);
 * every other city is accepted and shown as written, so any city can be added.
 */
export function canonicalCity(city: string): string {
  const value = city.trim().replace(/\s+/g, " ").toLowerCase();
  const known = Object.entries(MT_CITIES).find(([, spellings]) => spellings.includes(value))?.[0];
  return known ?? value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const MT_REPLY_HOURS = 12;
export const MT_ESCALATE_HOURS = 8;
export const MT_CONSENT_VERSION = "mt-enquiry-1";

/** Removes spacing from an international number; null when it is not one. */
export function normaliseMtPhone(input: string): string | null {
  const compact = input.trim().replace(/[ ().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
}
