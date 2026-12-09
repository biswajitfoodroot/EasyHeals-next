/**
 * Speciality-by-city landing pages and browse pages (plan items 16, 17, 18).
 *
 * Pages are built only from the approved speciality list and the cities providers really are in, never
 * from search text, and only where enough providers exist (no thin pages). Network providers come first.
 * Everything here is plain data; the pages render it.
 */
import { and, eq } from "drizzle-orm";

import { doctors, hospitals } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { networkDoctorIds, networkHospitalIds } from "@/lib/network-contact";
import { MIN_REVIEWS_FOR_RATING, loadSpecialityIndex, normalise, resolveSpecialities, type SpecialityIndex } from "@/lib/network-match";

type Db = typeof AppDb;

/** A speciality-city pair becomes a page only with this many providers. */
export const MIN_PROVIDERS_FOR_PAGE = 3;
/** Most providers listed per kind on one page (lists never fetch more than 100). */
export const PAGE_LIST_SIZE = 12;

const CITY_ALIASES: Record<string, string> = { bangalore: "bengaluru", bombay: "mumbai", madras: "chennai", calcutta: "kolkata", gurgaon: "gurugram", poona: "pune" };

export const slugify = (text: string) => normalise(text).replace(/ /g, "-");
export const citySlug = (city: string) => {
  const key = slugify(city);
  return CITY_ALIASES[key] ?? key;
};

export type LandingProvider = {
  kind: "hospital" | "doctor";
  id: string;
  name: string;
  slug: string;
  url: string;
  city: string;
  years: number | null;
  /** only with enough reviews */
  rating: number | null;
  reviewCount: number;
  network: boolean;
};

export type LandingPage = {
  speciality: string;
  specialitySlug: string;
  city: string;
  citySlug: string;
  hospitals: LandingProvider[];
  doctors: LandingProvider[];
  hospitalCount: number;
  doctorCount: number;
  networkCount: number;
};

export type LandingIndex = {
  pages: Map<string, LandingPage>;
  /** speciality slug -> title */
  specialities: Map<string, string>;
};

export type LandingRows = {
  hospitals: { id: string; name: string; slug: string; city: string; specialties: string[] | null; rating: number; reviewCount: number }[];
  doctors: { id: string; name: string; slug: string; city: string | null; specialization: string | null; specialties: string[] | null; years: number | null; rating: number; reviewCount: number }[];
  networkHospitals: Set<string>;
  networkDoctors: Set<string>;
};

const better = (a: LandingProvider, b: LandingProvider) =>
  Number(b.network) - Number(a.network) ||
  (b.years ?? 0) - (a.years ?? 0) ||
  (b.rating ?? 0) - (a.rating ?? 0) ||
  a.name.localeCompare(b.name);

/** Groups providers by approved speciality and city; keeps only pairs with enough providers. */
export function buildLandingIndex(rows: LandingRows, specialityIndex: SpecialityIndex): LandingIndex {
  const display = new Map<string, string>(); // city slug -> most common spelling seen
  const groups = new Map<string, { specId: string; city: string; hospitals: LandingProvider[]; doctors: LandingProvider[] }>();
  const add = (specId: string, city: string, provider: LandingProvider) => {
    const key = `${specId}|${citySlug(city)}`;
    const group = groups.get(key) ?? { specId, city, hospitals: [], doctors: [] };
    (provider.kind === "hospital" ? group.hospitals : group.doctors).push(provider);
    groups.set(key, group);
  };

  for (const h of rows.hospitals) {
    if (!h.city) continue;
    display.set(citySlug(h.city), display.get(citySlug(h.city)) ?? h.city);
    const provider: LandingProvider = {
      kind: "hospital", id: h.id, name: h.name, slug: h.slug, url: `/hospitals/${h.slug}`, city: h.city, years: null,
      rating: h.reviewCount >= MIN_REVIEWS_FOR_RATING && h.rating > 0 ? h.rating : null, reviewCount: h.reviewCount, network: rows.networkHospitals.has(h.id),
    };
    for (const specId of resolveSpecialities(h.specialties ?? [], specialityIndex)) add(specId, h.city, provider);
  }
  for (const d of rows.doctors) {
    if (!d.city) continue;
    display.set(citySlug(d.city), display.get(citySlug(d.city)) ?? d.city);
    const provider: LandingProvider = {
      kind: "doctor", id: d.id, name: d.name, slug: d.slug, url: `/doctors/${d.slug}`, city: d.city, years: d.years,
      rating: d.reviewCount >= MIN_REVIEWS_FOR_RATING && d.rating > 0 ? d.rating : null, reviewCount: d.reviewCount, network: rows.networkDoctors.has(d.id),
    };
    for (const specId of resolveSpecialities([d.specialization, ...(d.specialties ?? [])], specialityIndex)) add(specId, d.city, provider);
  }

  const pages = new Map<string, LandingPage>();
  for (const group of groups.values()) {
    if (group.hospitals.length + group.doctors.length < MIN_PROVIDERS_FOR_PAGE) continue;
    const title = specialityIndex.titles.get(group.specId)!;
    const cs = citySlug(group.city);
    const hospitalsSorted = group.hospitals.sort(better);
    const doctorsSorted = group.doctors.sort(better);
    pages.set(`${slugify(title)}/${cs}`, {
      speciality: title, specialitySlug: slugify(title), city: display.get(cs) ?? group.city, citySlug: cs,
      hospitals: hospitalsSorted.slice(0, PAGE_LIST_SIZE), doctors: doctorsSorted.slice(0, PAGE_LIST_SIZE),
      hospitalCount: hospitalsSorted.length, doctorCount: doctorsSorted.length,
      networkCount: [...hospitalsSorted, ...doctorsSorted].filter((p) => p.network).length,
    });
  }
  return { pages, specialities: new Map([...specialityIndex.titles.values()].map((title) => [slugify(title), title])) };
}

/** Facts for the "In brief" block: counts and names straight from the data, nothing written by hand. */
export function inBrief(page: LandingPage) {
  const networkHospitals = page.hospitals.filter((h) => h.network);
  return {
    speciality: page.speciality,
    city: page.city,
    hospitals: page.hospitalCount,
    doctors: page.doctorCount,
    network: page.networkCount,
    topNetwork: networkHospitals.slice(0, 3).map((h) => h.name),
  };
}

export const pagesForSpeciality = (index: LandingIndex, specialitySlug: string) =>
  [...index.pages.values()].filter((p) => p.specialitySlug === specialitySlug).sort((a, b) => b.hospitalCount + b.doctorCount - (a.hospitalCount + a.doctorCount));
export const pagesForCity = (index: LandingIndex, city: string) =>
  [...index.pages.values()].filter((p) => p.citySlug === city).sort((a, b) => b.hospitalCount + b.doctorCount - (a.hospitalCount + a.doctorCount));

/** Large id lists go to the database in batches, below its limit on parameters. */
async function inChunks(ids: string[], run: (ids: string[]) => Promise<Set<string>>, size = 400): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += size) for (const id of await run(ids.slice(i, i + size))) out.add(id);
  return out;
}

let cached: { at: number; value: LandingIndex } | null = null;

/** The index, held for ten minutes (pages themselves refresh hourly). */
export async function loadLandingIndex(db: Db, now = Date.now()): Promise<LandingIndex> {
  if (cached && now - cached.at < 10 * 60_000) return cached.value;
  const [specialityIndex, hospitalRows, doctorRows] = await Promise.all([
    loadSpecialityIndex(db),
    db.select({ id: hospitals.id, name: hospitals.name, slug: hospitals.slug, city: hospitals.city, specialties: hospitals.specialties, rating: hospitals.rating, reviewCount: hospitals.reviewCount })
      .from(hospitals).where(eq(hospitals.isActive, true)),
    db.select({ id: doctors.id, name: doctors.fullName, slug: doctors.slug, city: doctors.city, specialization: doctors.specialization, specialties: doctors.specialties, years: doctors.yearsOfExperience, rating: doctors.rating, reviewCount: doctors.reviewCount })
      .from(doctors).where(and(eq(doctors.isActive, true))),
  ]);
  const [networkHospitalSet, networkDoctorSet] = await Promise.all([
    networkHospitalIds(db, hospitalRows.map((h) => h.id)),
    inChunks(doctorRows.map((d) => d.id), (ids) => networkDoctorIds(db, ids)),
  ]);
  const value = buildLandingIndex({ hospitals: hospitalRows, doctors: doctorRows, networkHospitals: networkHospitalSet, networkDoctors: networkDoctorSet }, specialityIndex);
  cached = { at: now, value };
  return value;
}
