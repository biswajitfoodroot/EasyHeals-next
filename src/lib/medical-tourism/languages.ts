/**
 * Languages of the medical tourism module. The address decides the language
 * (/medicaltourism, /medicaltourism/fr, ...), independently of the site-wide cookie.
 * Set `published` only when every text is translated and approved by a reviewer.
 * Safe to import from proxy.ts: no server or browser dependencies.
 */

export const MT_BASE_PATH = "/medicaltourism";

export const MT_LANGUAGES = [
  { code: "en", name: "English", dir: "ltr", published: true },
  { code: "fr", name: "Français", dir: "ltr", published: false },
  { code: "sw", name: "Kiswahili", dir: "ltr", published: false },
  { code: "ar", name: "العربية", dir: "rtl", published: false },
  { code: "bn", name: "বাংলা", dir: "ltr", published: true },
  { code: "ha", name: "Hausa", dir: "ltr", published: false },
  { code: "hi", name: "हिन्दी", dir: "ltr", published: false },
  { code: "si", name: "සිංහල", dir: "ltr", published: false },
  { code: "ta", name: "தமிழ்", dir: "ltr", published: false },
  { code: "so", name: "Soomaali", dir: "ltr", published: false },
  { code: "am", name: "አማርኛ", dir: "ltr", published: false },
] as const;

export type MtLanguage = (typeof MT_LANGUAGES)[number];
export type MtLanguageCode = MtLanguage["code"];

export const MT_DEFAULT_LANGUAGE = MT_LANGUAGES[0];

export function findMtLanguage(code: string | null | undefined): MtLanguage | undefined {
  return MT_LANGUAGES.find((language) => language.code === code);
}

export function mtPath(code: MtLanguageCode): string {
  return code === MT_DEFAULT_LANGUAGE.code ? MT_BASE_PATH : `${MT_BASE_PATH}/${code}`;
}

export function isMtPath(pathname: string): boolean {
  return pathname === MT_BASE_PATH || pathname.startsWith(`${MT_BASE_PATH}/`);
}

/** Language named by a medical tourism address; English when the address names none. */
export function mtLanguageFromPath(pathname: string): MtLanguage {
  return findMtLanguage(pathname.split("/")[2]) ?? MT_DEFAULT_LANGUAGE;
}

/**
 * Languages whose page is a short ad landing page: pitch, a few trust points and
 * the enquiry form, without the full guide sections. Paid Bangladesh traffic lands
 * here and was leaving before reaching the form (72% bounce).
 */
const LEAN_LANGUAGES: readonly string[] = ["bn"];
export const isLeanLanguage = (code: string): boolean => LEAN_LANGUAGES.includes(code);
/** Sections a lean page still has, so menu links never point at a missing anchor. */
export const LEAN_SECTION_IDS = ["journey", "faq"] as const;
