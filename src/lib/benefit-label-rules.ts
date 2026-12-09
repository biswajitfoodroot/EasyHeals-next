/** Pure rules for the benefit chip wording: safe to import from client components. */
import { LOCALES } from "@/i18n/translations";

export const BENEFIT_KEYS = ["benefitBooking", "benefitHospital", "benefitPrices", "benefitOptions"] as const;
export type BenefitKey = (typeof BENEFIT_KEYS)[number];
export const MAX_LABEL_LENGTH = 60;
export type BenefitLabels = Record<string, Partial<Record<BenefitKey, string>>>;

/** Keeps only known languages and benefits, trimmed, short, and free of markup or links. */
export function sanitizeBenefitLabels(input: unknown): BenefitLabels {
  const out: BenefitLabels = {};
  if (!input || typeof input !== "object") return out;
  const known = new Set(LOCALES.map((l) => l.code as string));
  for (const [locale, labels] of Object.entries(input as Record<string, unknown>)) {
    if (!known.has(locale) || !labels || typeof labels !== "object") continue;
    for (const key of BENEFIT_KEYS) {
      const raw = (labels as Record<string, unknown>)[key];
      if (typeof raw !== "string") continue;
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text || text.length > MAX_LABEL_LENGTH || /[<>]|https?:|www\./i.test(text)) continue;
      (out[locale] ??= {})[key] = text;
    }
  }
  return out;
}

