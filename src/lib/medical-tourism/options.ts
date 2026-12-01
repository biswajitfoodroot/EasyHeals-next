/** Fixed choices shared by the pages, the APIs and the admin screen. */

export const MT_COUNTRY_IDS = ["bangladesh", "nigeria", "kenya", "iraq", "oman", "united-kingdom", "other"] as const;

export const MT_TREATMENT_IDS = ["cardiac", "cancer", "orthopaedics", "neuro-spine", "transplant", "fertility", "other", "not-sure"] as const;

/** Hospital-led assessment and approvals: no price ranges are shown for these. */
export const MT_RESTRICTED_TREATMENTS: readonly string[] = ["transplant", "fertility"];

export const MT_CHANNELS = ["whatsapp", "callback", "email"] as const;

export const MT_NEED_IDS = ["interpreter", "food", "prayer", "female-clinician", "family"] as const;

export const MT_STATUSES = ["new", "contacted", "qualified", "closed", "spam"] as const;

/** Launch cities, each with the spellings found in the hospital directory. */
export const MT_CITIES: Record<string, readonly string[]> = {
  Delhi: ["delhi", "new delhi"],
  Mumbai: ["mumbai"],
  Chennai: ["chennai"],
  Bangalore: ["bangalore", "bengaluru"],
  Hyderabad: ["hyderabad"],
  Kolkata: ["kolkata"],
};

/** The launch city a hospital's city belongs to, or null if it is outside all six. */
export function launchCity(city: string): string | null {
  const value = city.trim().toLowerCase();
  return Object.entries(MT_CITIES).find(([, spellings]) => spellings.includes(value))?.[0] ?? null;
}

export const MT_REPLY_HOURS = 12;
export const MT_ESCALATE_HOURS = 8;
export const MT_CONSENT_VERSION = "mt-enquiry-1";

/** Removes spacing from an international number; null when it is not one. */
export function normaliseMtPhone(input: string): string | null {
  const compact = input.trim().replace(/[ ().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
}
