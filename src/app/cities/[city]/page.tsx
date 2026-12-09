import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CityBrowseView } from "@/components/landing/LandingViews";
import { db } from "@/db/client";
import { loadLandingIndex, pagesForCity } from "@/lib/landing";
import { absoluteUrl, buildBreadcrumbJsonLd, buildMetadata, serializeJsonLd } from "@/lib/seo";

export const revalidate = 3600;

type Params = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { city } = await params;
  const pages = pagesForCity(await loadLandingIndex(db), city);
  if (pages.length === 0) return buildMetadata({ title: "City not found", description: "This city page is unavailable.", path: `/cities/${city}` });
  return buildMetadata({
    title: `Hospitals and Doctors in ${pages[0].city} by Speciality | EasyHeals`,
    description: `Find hospitals and doctors in ${pages[0].city} by speciality. EasyHeals Network providers are listed first.`,
    path: `/cities/${city}`,
  });
}

export default async function CityPage({ params }: Params) {
  const { city } = await params;
  const pages = pagesForCity(await loadLandingIndex(db), city);
  if (pages.length === 0) notFound();
  const jsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: absoluteUrl("/") },
    { name: "Cities", url: absoluteUrl("/cities") },
    { name: pages[0].city, url: absoluteUrl(`/cities/${city}`) },
  ]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <CityBrowseView title={pages[0].city} citySlugValue={city} items={pages.map((p) => ({ label: p.speciality, href: `/specialities/${p.specialitySlug}/${p.citySlug}`, count: p.hospitalCount + p.doctorCount }))} />
    </>
  );
}
