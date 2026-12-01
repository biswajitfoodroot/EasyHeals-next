import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { availableArticles, mtArticlePath } from "@/lib/medical-tourism/articles";
import { MT_SITE_URL } from "@/lib/medical-tourism/config";
import { hasMtTranslation } from "@/lib/medical-tourism/content";
import { MT_LANGUAGES, mtPath } from "@/lib/medical-tourism/languages";

export const dynamic = "force-dynamic";

/** Sitemap of the medical tourism pages. Unapproved pages are never listed. */
export async function GET() {
  if (!(await isFeatureEnabled("medical_tourism"))) return new Response("Not found", { status: 404 });

  const entries = MT_LANGUAGES.filter((language) => language.published && hasMtTranslation(language.code)).flatMap((language) => [
    { path: mtPath(language.code), updated: undefined as string | undefined },
    ...availableArticles(language.code, false).map((page) => ({ path: mtArticlePath(language.code, page.slug), updated: page.updated })),
  ]);

  const urls = entries
    .map((entry) => `  <url><loc>${MT_SITE_URL}${entry.path}</loc>${entry.updated ? `<lastmod>${entry.updated}</lastmod>` : ""}</url>`)
    .join("\n");

  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, s-maxage=3600" },
  });
}
