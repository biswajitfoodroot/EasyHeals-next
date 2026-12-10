import type { MtLanguageCode } from "../languages";
import { bn } from "./bn";
import { en } from "./en";

export type MtContent = typeof en;

/**
 * Translations that have been added. A language without an entry shows English,
 * and is only reachable in design review mode until it is marked published.
 */
const translations: Partial<Record<MtLanguageCode, MtContent>> = { en, bn };

export function getMtContent(code: MtLanguageCode): MtContent {
  return translations[code] ?? en;
}

export function hasMtTranslation(code: MtLanguageCode): boolean {
  return code in translations;
}
