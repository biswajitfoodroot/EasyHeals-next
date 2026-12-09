import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LandingPageView } from "@/components/landing/LandingViews";
import { db } from "@/db/client";
import { inBrief, loadLandingIndex, pagesForCity, pagesForSpeciality } from "@/lib/landing";
import { approvedFor } from "@/lib/seo-keyword-review";
import { dictionaries } from "@/i18n/translations";
import { absoluteUrl, buildBreadcrumbJsonLd, buildFAQJsonLd, buildItemListJsonLd, buildMetadata, serializeJsonLd } from "@/lib/seo";

export const revalidate = 3600;

const fillFaq = (text: string, page: { speciality: string; city: string; hospitalCount: number; doctorCount: number; networkCount: number }) =>
  text.replaceAll("{speciality}", page.speciality).replaceAll("{city}", page.city).replace("{hospitals}", String(page.hospitalCount))
    .replace("{doctors}", String(page.doctorCount)).replace("{network}", String(page.networkCount));

type Params = { params: Promise<{ slug: string; city: string }> };

async function findPage(slug: string, city: string) {
  const index = await loadLandingIndex(db);
  return { index, page: index.pages.get(`${slug}/${city}`) };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, city } = await params;
  const { page } = await findPage(slug, city);
  if (!page) return buildMetadata({ title: "Page not found", description: "This page is unavailable.", path: `/specialities/${slug}/${city}` });
  const brief = inBrief(page);
  const keywords = await approvedFor(db, slug, city);
  return buildMetadata({
    title: `${keywords.title ?? `${page.speciality} in ${page.city}`}: Hospitals and Doctors | EasyHeals`,
    description: `${brief.hospitals} hospitals and ${brief.doctors} doctors for ${page.speciality.toLowerCase()} in ${page.city}. ${brief.network} are in the EasyHeals Network, with help for appointments and prices.`,
    path: `/specialities/${slug}/${city}`,
  });
}

export default async function LandingRoute({ params }: Params) {
  const { slug, city } = await params;
  const { index, page } = await findPage(slug, city);
  if (!page) notFound();
  const keywords = await approvedFor(db, slug, city);
  const otherCities = pagesForSpeciality(index, slug).filter((p) => p.citySlug !== city).slice(0, 12);
  const otherSpecialities = pagesForCity(index, city).filter((p) => p.specialitySlug !== slug).slice(0, 12);
  const jsonLd = [
    buildBreadcrumbJsonLd([
      { name: "Home", url: absoluteUrl("/") },
      { name: "Specialities", url: absoluteUrl("/specialities") },
      { name: page.speciality, url: absoluteUrl(`/specialities/${slug}`) },
      { name: page.city, url: absoluteUrl(`/specialities/${slug}/${city}`) },
    ]),
    // the same three answers the page shows (English copy for search engines)
    buildFAQJsonLd(([1, 2, 3] as const).map((n) => ({
      question: fillFaq(dictionaries.en.landing![`faqQ${n}`], page),
      answer: fillFaq(dictionaries.en.landing![`faqA${n}`], page),
    }))),
    buildItemListJsonLd([...page.hospitals, ...page.doctors].map((p) => ({ name: p.name, url: p.url }))),
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <LandingPageView page={page} otherCities={otherCities} otherSpecialities={otherSpecialities} keywords={keywords} />
    </>
  );
}
