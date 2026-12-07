/**
 * One list of languages, marked domestic, international and first-release (action register D1).
 *
 * - domestic:      the language has a translated screen set for patients in India (src/i18n/translations.ts)
 * - international: the language is offered on Medical Tourism (src/lib/medical-tourism/languages.ts)
 * - first:         one of the eight languages agreed for the first international release (decision Q5)
 *
 * Whether a language is published is decided where its texts live (MT_LANGUAGES[].published): a
 * language is switched on only after a native speaker has reviewed every text.
 * The two language files stay where they are; a test keeps them in step with this list.
 */

export const LANGUAGE_AUDIENCES = {
  en: { domestic: true, international: true, first: true },
  hi: { domestic: true, international: true, first: true },
  mr: { domestic: true, international: false, first: false },
  ta: { domestic: true, international: true, first: true },
  bn: { domestic: true, international: true, first: true },
  ml: { domestic: true, international: false, first: false },
  kn: { domestic: true, international: false, first: false },
  te: { domestic: true, international: false, first: false },
  ar: { domestic: true, international: true, first: true },
  si: { domestic: true, international: true, first: true },
  fr: { domestic: false, international: true, first: true },
  sw: { domestic: false, international: true, first: true },
  ha: { domestic: false, international: true, first: true },
  // offered later, not in the first release
  so: { domestic: false, international: true, first: false },
  am: { domestic: false, international: true, first: false },
} as const;

export type LanguageCode = keyof typeof LANGUAGE_AUDIENCES;

/** The cookie that holds the site-wide language (read by LocaleContext). */
export const SITE_LOCALE_COOKIE = "easyheals_locale";

/**
 * Cookie text that makes the rest of the site follow a language chosen on Medical Tourism,
 * or null when the site has no screens in that language yet (then the site keeps its own choice).
 */
export function siteLocaleCookie(code: string): string | null {
  const entry = (LANGUAGE_AUDIENCES as Record<string, { domestic: boolean }>)[code];
  return entry?.domestic ? `${SITE_LOCALE_COOKIE}=${code}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax` : null;
}
