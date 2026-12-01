/** Which country, treatment and guide pages are open, and their addresses. */
import { MT_PAGES_EN, type MtPageContent } from "./content/pages-en";
import { MT_DEFAULT_LANGUAGE, mtPath, type MtLanguageCode } from "./languages";

export type { MtPageContent };

export const mtArticlePath = (language: MtLanguageCode, slug: string) => `${mtPath(language)}/${slug}`;

/**
 * Approved pages are public. Design review mode (`preview`) opens every page.
 * Only English text exists so far, so other languages open only in preview.
 */
export function availableArticles(language: MtLanguageCode, preview: boolean): MtPageContent[] {
  if (preview) return MT_PAGES_EN;
  if (language !== MT_DEFAULT_LANGUAGE.code) return [];
  return MT_PAGES_EN.filter((page) => page.review !== null);
}

export function findArticle(language: MtLanguageCode, slug: string, preview: boolean): MtPageContent | undefined {
  return availableArticles(language, preview).find((page) => page.slug === slug);
}

/** slug → address, for links that should appear only when the page is open */
export function articleLinks(language: MtLanguageCode, preview: boolean): Record<string, string> {
  return Object.fromEntries(availableArticles(language, preview).map((page) => [page.slug, mtArticlePath(language, page.slug)]));
}

export const countrySlug = (countryId: string) => MT_PAGES_EN.find((page) => page.countryId === countryId)?.slug;
export const treatmentSlug = (treatmentId: string) => MT_PAGES_EN.find((page) => page.treatmentId === treatmentId)?.slug;
