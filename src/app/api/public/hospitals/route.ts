import { NextRequest, NextResponse } from "next/server";

import { rateLimitResponse } from "@/lib/security/rate-limit";

import { listHospitalsDirectory, NETWORK_DIRECTORY_LIMIT } from "@/lib/profile-data";
import { normalizeCityName } from "@/lib/strings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // a person pages through a list a few times a minute; a scraper does not
  const limited = await rateLimitResponse(req, "public_list", 60, 60);
  if (limited) return limited;
  const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset") ?? 0));
  const q = req.nextUrl.searchParams.get("q") ?? undefined;
  const city = req.nextUrl.searchParams.get("city") ?? undefined;
  const networkOnly = req.nextUrl.searchParams.get("network") === "1";
  const limit = networkOnly ? NETWORK_DIRECTORY_LIMIT : 20;
  const { items, hasMore } = await listHospitalsDirectory(limit, offset, q, city, networkOnly);

  const data = items.map((row) => ({
    id: row.id,
    name: row.name,
    city: normalizeCityName(row.city),
    state: row.state,
    specialties: row.specialties,
    rating: row.rating,
    reviewCount: row.reviewCount,
    verified: row.verified,
    subtitle: row.description,
    url: `/hospitals/${row.slug}`,
    networkTierCode: row.networkTierCode,
  }));

  return NextResponse.json({ data, hasMore });
}
