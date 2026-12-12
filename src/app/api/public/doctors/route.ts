import { NextRequest, NextResponse } from "next/server";

import { rateLimitResponse } from "@/lib/security/rate-limit";

import { listDoctorsDirectory } from "@/lib/profile-data";
import { spokenLanguage } from "@/lib/search-synonyms";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // a person pages through a list a few times a minute; a scraper does not
  const limited = await rateLimitResponse(req, "public_list", 60, 60);
  if (limited) return limited;
  const offset = Math.max(0, Number(req.nextUrl.searchParams.get("offset") ?? 0));
  const q = req.nextUrl.searchParams.get("q") ?? undefined;
  const city = req.nextUrl.searchParams.get("city") ?? undefined;
  const speaks = spokenLanguage(req.nextUrl.searchParams.get("speaks")) ?? undefined;
  let listing: Awaited<ReturnType<typeof listDoctorsDirectory>>;
  try {
    listing = await listDoctorsDirectory(100, offset, q, city, speaks);
  } catch {
    // a clear, retryable answer instead of a bare 500
    return NextResponse.json({ error: "temporarily_unavailable" }, { status: 503, headers: { "Retry-After": "2" } });
  }
  const { items, hasMore } = listing;

  const data = items.map((row) => ({
    id: row.id,
    name: row.fullName,
    city: row.city ?? "India",
    state: row.state,
    specialties: row.specialties.length ? row.specialties : row.specialization ? [row.specialization] : [],
    rating: row.rating,
    reviewCount: row.reviewCount,
    verified: row.verified,
    yearsOfExperience: row.yearsOfExperience,
    subtitle: row.specialization,
    url: `/doctors/${row.slug}`,
  }));

  return NextResponse.json({ data, hasMore });
}
