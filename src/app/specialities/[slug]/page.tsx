import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SpecialityBrowseView } from "@/components/landing/LandingViews";
import { db } from "@/db/client";
import { loadLandingIndex, pagesForSpeciality } from "@/lib/landing";
import { absoluteUrl, buildBreadcrumbJsonLd, buildMetadata, serializeJsonLd } from "@/lib/seo";

export const revalidate = 3600;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const index = await loadLandingIndex(db);
  const title = index.specialities.get(slug);
  if (!title || pagesForSpeciality(index, slug).length === 0) return buildMetadata({ title: "Speciality not found", description: "This speciality page is unavailable.", path: `/specialities/${slug}` });
  return buildMetadata({
    title: `${title} Hospitals and Doctors by City | EasyHeals`,
    description: `Find ${title} hospitals and doctors in your city. EasyHeals Network providers are listed first, with help for appointments and prices.`,
    path: `/specialities/${slug}`,
  });
}

export default async function SpecialityPage({ params }: Params) {
  const { slug } = await params;
  const index = await loadLandingIndex(db);
  const title = index.specialities.get(slug);
  const pages = title ? pagesForSpeciality(index, slug) : [];
  if (!title || pages.length === 0) notFound();
  const jsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: absoluteUrl("/") },
    { name: "Specialities", url: absoluteUrl("/specialities") },
    { name: title, url: absoluteUrl(`/specialities/${slug}`) },
  ]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <SpecialityBrowseView title={title} specialitySlug={slug} pages={pages.map((p) => ({ slug: p.citySlug, label: p.city, count: p.hospitalCount + p.doctorCount }))} />
    </>
  );
}
