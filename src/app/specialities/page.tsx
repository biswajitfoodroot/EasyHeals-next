import type { Metadata } from "next";

import { SpecialityBrowseView } from "@/components/landing/LandingViews";
import { db } from "@/db/client";
import { loadLandingIndex } from "@/lib/landing";
import { absoluteUrl, buildBreadcrumbJsonLd, buildMetadata, serializeJsonLd } from "@/lib/seo";

export const revalidate = 3600;

export const metadata: Metadata = buildMetadata({
  title: "Specialities | Find Hospitals and Doctors by Speciality | EasyHeals",
  description: "Browse medical specialities and see the cities where EasyHeals lists hospitals and doctors, with EasyHeals Network providers first.",
  path: "/specialities",
});

export default async function SpecialitiesPage() {
  const index = await loadLandingIndex(db);
  const counts = new Map<string, number>();
  for (const page of index.pages.values()) counts.set(page.specialitySlug, (counts.get(page.specialitySlug) ?? 0) + page.hospitalCount + page.doctorCount);
  const pages = [...counts.entries()].map(([slug, count]) => ({ slug, label: index.specialities.get(slug) ?? slug, count })).sort((a, b) => a.label.localeCompare(b.label));
  const jsonLd = buildBreadcrumbJsonLd([{ name: "Home", url: absoluteUrl("/") }, { name: "Specialities", url: absoluteUrl("/specialities") }]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <SpecialityBrowseView title={null} pages={pages} />
    </>
  );
}
