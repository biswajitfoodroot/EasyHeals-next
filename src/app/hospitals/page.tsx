import type { Metadata } from "next";

import { DirectorySearchList } from "@/components/profiles/DirectorySearchList";
import { listHospitalsDirectory, listHospitalsFilterMeta, NETWORK_DIRECTORY_LIMIT } from "@/lib/profile-data";
import { serializeJsonLd, buildMetadata, buildItemListJsonLd, absoluteUrl } from "@/lib/seo";
import { normalizeCityName } from "@/lib/strings";

export const revalidate = 3600;

export const metadata: Metadata = buildMetadata({
  title: "Find Verified Hospitals in India | Book Appointments | EasyHeals",
  description: "Discover verified private hospitals with intelligent filters, map-ready profiles, and doctor affiliations.",
  path: "/hospitals",
});

export default async function HospitalsPage() {
  const [network, metaRows] = await Promise.all([
    listHospitalsDirectory(NETWORK_DIRECTORY_LIMIT, 0, undefined, undefined, true),
    listHospitalsFilterMeta(),
  ]);

  // Default to network hospitals; fall back to the full list so the page is never empty.
  const defaultNetworkOnly = network.items.length > 0;
  const { items: rows, hasMore } = defaultNetworkOnly ? network : await listHospitalsDirectory(20, 0);

  const cityOptions = Array.from(new Set(metaRows.map((item) => normalizeCityName(item.city)))).sort((a, b) => a.localeCompare(b));

  const jsonLd = buildItemListJsonLd(
    rows.map((row) => ({
      name: row.name,
      url: `/hospitals/${row.slug}`,
    }))
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <DirectorySearchList
        kind="hospital"
        cityOptions={cityOptions}
        hasMore={hasMore}
        defaultNetworkOnly={defaultNetworkOnly}
        items={rows.map((row) => ({
          id: row.id,
          name: row.name,
          city: normalizeCityName(row.city),
          state: row.state,
          specialties: row.specialties,
          rating: row.rating,
          reviewCount: row.reviewCount,
          verified: row.verified,
          subtitle: row.description ?? null,
          url: `/hospitals/${row.slug}`,
          networkTierCode: row.networkTierCode,
        }))}
      />
    </>
  );
}

