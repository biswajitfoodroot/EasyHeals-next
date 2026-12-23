import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { unstable_cache } from "next/cache";

import { MtArticle } from "@/components/medical-tourism/MtArticle";
import { MtPage } from "@/components/medical-tourism/MtPage";
import { db } from "@/db/client";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { articleLinks, availableArticles, findArticle, mtArticlePath, type MtPageContent } from "@/lib/medical-tourism/articles";
import { MT_PREVIEW, MT_SITE_URL } from "@/lib/medical-tourism/config";
import { getMtContent, hasMtTranslation } from "@/lib/medical-tourism/content";
import { applyNetworkDeskContact } from "@/lib/network-contact";
import { findMtLanguage, MT_DEFAULT_LANGUAGE, MT_LANGUAGES, mtPath, type MtLanguage } from "@/lib/medical-tourism/languages";
import { PREVIEW_PARTNERS } from "@/lib/medical-tourism/partners";
import { listPublicHospitals, listPublicPartners, listPublicPrices } from "@/lib/medical-tourism/server/directory";
import { articleJsonLd, serializeJsonLd } from "@/lib/medical-tourism/structured-data";

type Props = { params: Promise<{ path?: string[] }> };

/** Design review only: the three directory examples from the design. */
const PREVIEW_HOSPITALS = [
  { city: "Kolkata", name: "Manipal Hospitals EM Bypass", slug: "manipal-hospitals-em-bypass-kolkata" },
  { city: "Mumbai", name: "Fortis Hospital Mumbai", slug: "fortis-hospital-mumbai" },
  { city: "Chennai", name: "Apollo Hospitals Chennai", slug: "apollo-hospitals-chennai-chennai" },
];

function isAvailable(language: MtLanguage): boolean {
  return MT_PREVIEW || (language.published && hasMtTranslation(language.code));
}

/**
 * Reads "/medicaltourism[/{language}][/{page}]". English has no language segment.
 * Returns null for anything that should be "not found".
 */
function resolve(path: string[] = []): { language: MtLanguage; article?: MtPageContent } | null {
  const named = findMtLanguage(path[0]);
  if (named && named.code === MT_DEFAULT_LANGUAGE.code) return null;
  const language = named ?? MT_DEFAULT_LANGUAGE;
  const rest = named ? path.slice(1) : path;
  if (!isAvailable(language) || rest.length > 1) return null;
  if (rest.length === 0) return { language };
  const article = findArticle(language.code, rest[0], MT_PREVIEW);
  return article ? { language, article } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const route = resolve((await params).path);
  if (!route) return {};
  const { language, article } = route;
  const { meta } = getMtContent(language.code);
  const title = article?.title ?? meta.title;
  const description = article?.description ?? meta.description;
  const address = (code: MtLanguage["code"]) => `${MT_SITE_URL}${article ? mtArticlePath(code, article.slug) : mtPath(code)}`;
  const url = address(language.code);
  const image = `${MT_SITE_URL}/mt-assets/consultation.webp`;
  // list only the languages in which this page is actually published
  const alternates = Object.fromEntries(
    MT_LANGUAGES
      .filter((item) => item.published && hasMtTranslation(item.code))
      .filter((item) => !article || availableArticles(item.code, false).some((page) => page.slug === article.slug))
      .map((item) => [item.code, address(item.code)]),
  );

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: Object.keys(alternates).length ? { ...alternates, "x-default": address(MT_DEFAULT_LANGUAGE.code) } : undefined,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: "EasyHeals",
      type: article ? "article" : "website",
      locale: language.code,
      images: [{ url: image, alt: meta.imageAlt }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    ...(MT_PREVIEW ? { robots: { index: false, follow: false } } : {}),
  };
}

/** Approved hospitals and partners. Design review mode shows samples while there are none. */
// Kept for 5 minutes: the lists change rarely, and every uncached visit used to wait on several database round trips.
// A failure throws inside the cache (so an empty result is never stored) and is caught outside it.
const cachedHospitals = unstable_cache(
  // network hospitals show the EasyHeals desk, never their own contact
  async () => applyNetworkDeskContact(db, await listPublicHospitals(db)),
  ["mt-public-hospitals"],
  { revalidate: 300 },
);
const cachedPartners = unstable_cache(async () => listPublicPartners(db), ["mt-public-partners"], { revalidate: 300 });

async function loadDirectory() {
  // an unavailable database must not take the page down
  const [hospitals, partners] = await Promise.all([
    cachedHospitals().catch(() => []),
    cachedPartners().catch(() => []),
  ]);
  return {
    hospitals: MT_PREVIEW && hospitals.length === 0 ? PREVIEW_HOSPITALS : hospitals,
    partners: MT_PREVIEW && partners.length === 0 ? PREVIEW_PARTNERS : partners,
  };
}

export default async function MedicalTourismPage({ params }: Props) {
  const route = resolve((await params).path);
  if (!route || !(await isFeatureEnabled("medical_tourism"))) notFound();
  const { language, article } = route;

  const content = getMtContent(language.code);
  const directory = await loadDirectory();
  const shell = {
    content,
    language,
    languages: MT_LANGUAGES.filter(isAvailable).map(({ code, name }) => ({ code, name })),
    partners: directory.partners,
    links: articleLinks(language.code, MT_PREVIEW),
  };

  if (!article) return <MtPage {...shell} hospitals={directory.hospitals} />;

  const prices = article.treatmentId ? await listPublicPrices(db, article.treatmentId).catch(() => []) : [];
  const related = availableArticles(language.code, MT_PREVIEW)
    .filter((page) => page.slug !== article.slug && (page.kind === "guide" || page.kind === article.kind))
    .slice(0, 8)
    .map((page) => ({ slug: page.slug, title: page.title, href: mtArticlePath(language.code, page.slug) }));
  const jsonLd = articleJsonLd(
    article,
    { page: `${MT_SITE_URL}${mtArticlePath(language.code, article.slug)}`, hub: `${MT_SITE_URL}${mtPath(language.code)}`, home: MT_SITE_URL },
    { home: content.hero.home, hub: content.hero.current },
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <MtArticle {...shell} page={article} prices={prices} related={related} />
    </>
  );
}
