import type { Metadata } from "next";

import { CityBrowseView } from "@/components/landing/LandingViews";
import { db } from "@/db/client";
import { loadLandingIndex } from "@/lib/landing";
import { absoluteUrl, buildBreadcrumbJsonLd, buildMetadata, serializeJsonLd } from "@/lib/seo";

export const revalidate = 3600;

export const metadata: Metadata = buildMetadata({
  title: "Cities | Find Hospitals and Doctors by City | EasyHeals",
  description: "Browse cities and see the medical specialities available there, with EasyHeals Network hospitals and doctors first.",
  path: "/cities",
});

export default async function CitiesPage() {
  const index = await loadLandingIndex(db);
  const cities = new Map<string, { label: string; count: number }>();
  for (const page of index.pages.values()) {
    const held = cities.get(page.citySlug) ?? { label: page.city, count: 0 };
    held.count += page.hospitalCount + page.doctorCount;
    cities.set(page.citySlug, held);
  }
  const items = [...cities.entries()].map(([slug, v]) => ({ label: v.label, href: `/cities/${slug}`, count: v.count })).sort((a, b) => a.label.localeCompare(b.label));
  const jsonLd = buildBreadcrumbJsonLd([{ name: "Home", url: absoluteUrl("/") }, { name: "Cities", url: absoluteUrl("/cities") }]);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <CityBrowseView title={null} items={items} />
    </>
  );
}
