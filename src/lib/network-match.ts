/**
 * Network match (plan items 8 and 31): for a page about a hospital, doctor or treatment, the
 * EasyHeals network providers that fit best. Replaces the old "Nearby" lists, which ranked by city
 * and rating only and sent patients to places outside the network.
 *
 * Who is shown: network providers only (an accepted agreement with a tier), with the same
 * speciality (from the approved speciality map) or offering the treatment viewed.
 * Ranked: same city first, then every other city; closer, then fit, then rating (counted only with
 * enough reviews), then network tier. Fit follows what the viewed page is mostly about, so a cancer
 * hospital is matched on cancer care and not on the departments every hospital has.
 *
 * Cards carry no phone or email; patients reach network providers through EasyHeals.
 */
import { and, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";

import { doctorHospitalAffiliations, doctors, hospitals, providerAgreements, taxonomyEdges, taxonomyNodes } from "@/db/schema";
import { domesticScope } from "@/lib/network-scope";
import type { db as AppDb } from "@/db/client";
import { MAPPABLE_TYPES } from "@/lib/speciality-map";

type Db = typeof AppDb;

/** A rating counts only from this many reviews, so one 5-star review cannot outrank real experience. */
export const MIN_REVIEWS_FOR_RATING = 5;

// ── Specialities ──────────────────────────────────────────────────────────────

export type SpecialityIndex = {
  /** speciality id -> its title */
  titles: Map<string, string>;
  /** normalised speciality title -> id */
  byTitle: Map<string, string>;
  /** normalised treatment/procedure/test title -> speciality id (the approved map) */
  byItem: Map<string, string>;
};

/** Lower case, letters and digits only, single spaces: "Cardiac Sciences" and "cardiac-sciences" compare equal. */
export function normalise(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Names hospitals use for a department that differ from the speciality list's own title.
const ALIASES: Record<string, string> = {
  "cardiac sciences": "cardiology",
  "heart": "cardiology",
  "neurosciences": "neurology",
  "neuro sciences": "neurology",
  "pediatrics": "paediatrics",
  "orthopedics": "orthopaedics",
  "gynecology": "gynaecology",
  "obstetrics and gynaecology": "gynaecology",
  "ent": "ent",
  "ear nose throat": "ent",
  "skin": "dermatology",
  "cancer": "oncology",
  "kidney": "nephrology",
  "eye": "ophthalmology",
};

export function buildSpecialityIndex(
  nodes: { id: string; type: string; title: string }[],
  edges: { parent: string; child: string }[],
): SpecialityIndex {
  const specialities = nodes.filter((node) => node.type === "specialty");
  const titles = new Map(specialities.map((node) => [node.id, node.title]));
  const byTitle = new Map(specialities.map((node) => [normalise(node.title), node.id]));
  const itemTitle = new Map(nodes.filter((node) => (MAPPABLE_TYPES as readonly string[]).includes(node.type)).map((node) => [node.id, node.title]));
  const byItem = new Map<string, string>();
  for (const edge of edges) {
    const title = itemTitle.get(edge.child);
    if (title && titles.has(edge.parent)) byItem.set(normalise(title), edge.parent);
  }
  return { titles, byTitle, byItem };
}

/** The specialities these free-text names (departments, treatments, a doctor's title) point to. */
export function resolveSpecialities(texts: (string | null | undefined)[], index: SpecialityIndex): Set<string> {
  const found = new Set<string>();
  for (const raw of texts) {
    if (!raw) continue;
    const text = normalise(raw);
    if (!text) continue;

    const exact = index.byTitle.get(text) ?? index.byItem.get(text) ?? index.byTitle.get(ALIASES[text] ?? "");
    if (exact) { found.add(exact); continue; }

    // "ENT Specialist", "Head & Neck Surgical Oncology": a speciality's name as whole words inside it
    const padded = ` ${text} `;
    for (const [title, id] of index.byTitle) {
      if (title.length >= 3 && padded.includes(` ${title} `)) found.add(id);
    }
    for (const [alias, target] of Object.entries(ALIASES)) {
      const id = index.byTitle.get(target);
      if (id && alias.length >= 3 && padded.includes(` ${alias} `)) found.add(id);
    }
  }
  return found;
}

let cachedIndex: { at: number; value: SpecialityIndex } | null = null;

/** The approved speciality map, held for ten minutes (pages themselves refresh hourly). */
export async function loadSpecialityIndex(db: Db, now = Date.now()): Promise<SpecialityIndex> {
  if (cachedIndex && now - cachedIndex.at < 10 * 60_000) return cachedIndex.value;
  const nodes = await db
    .select({ id: taxonomyNodes.id, type: taxonomyNodes.type, title: taxonomyNodes.title })
    .from(taxonomyNodes)
    .where(eq(taxonomyNodes.isActive, true));
  const specialityIds = nodes.filter((node) => node.type === "specialty").map((node) => node.id);
  const edges = specialityIds.length
    ? await db
        .select({ parent: taxonomyEdges.parentNodeId, child: taxonomyEdges.childNodeId })
        .from(taxonomyEdges)
        .where(inArray(taxonomyEdges.parentNodeId, specialityIds))
    : [];
  const value = buildSpecialityIndex(nodes, edges);
  cachedIndex = { at: now, value };
  return value;
}

// Departments almost every hospital has: sharing one says little about what a patient came for.
const SUPPORT = new Set(["anaesthesiology", "emergency medicine", "general surgery", "general medicine internal medicine", "radiology imaging", "nutrition dietetics", "physical medicine rehabilitation", "dental oral surgery"]);

/** How much each speciality matters on the page viewed: the more of its departments, the more it counts. */
export function specialityWeights(departments: string[], index: SpecialityIndex): Map<string, number> {
  const weights = new Map<string, number>();
  for (const department of departments) {
    for (const id of resolveSpecialities([department], index)) {
      weights.set(id, (weights.get(id) ?? 0) + (SUPPORT.has(normalise(index.titles.get(id) ?? "")) ? 0.05 : 1));
    }
  }
  return weights;
}

// ── Cards ─────────────────────────────────────────────────────────────────────

export type MatchReason =
  | { kind: "speciality-city"; speciality: string; city: string }
  | { kind: "speciality-near"; speciality: string; city: string; km: number }
  | { kind: "speciality"; speciality: string; city: string }
  | { kind: "treatment"; treatment: string; city: string };

export type NetworkMatchCard = {
  kind: "hospital" | "doctor";
  id: string;
  name: string;
  url: string;
  city: string;
  speciality: string | null;
  yearsOfExperience: number | null;
  /** only with enough reviews; otherwise null */
  rating: number | null;
  reviewCount: number;
  tier: string | null;
  /** doctors: where they work */
  hospitalName: string | null;
  languages: string[];
  /** hospitals: two or three main procedures */
  procedures: string[];
  reason: MatchReason;
  /** distance from the place asked about, when both have coordinates */
  km?: number | null;
  /** in the same state as the place asked about */
  sameState?: boolean;
};

/** Farthest a hospital or doctor may be and still be offered as "near". */
export const MAX_OFFER_KM = 300;

/** Same city, within {@link MAX_OFFER_KM}, or (with no coordinates) in the same state. */
export function isNearEnough(card: Pick<NetworkMatchCard, "reason" | "km" | "sameState">): boolean {
  if (card.reason.kind === "speciality-city") return true;
  if (card.km != null) return card.km <= MAX_OFFER_KM;
  return Boolean(card.sameState);
}

const TIER_RANK: Record<string, number> = { premium: 0, partner: 1, basic: 2 };
const tierRank = (tier: string | null) => TIER_RANK[tier ?? ""] ?? 3;

const cityKey = (city: string | null | undefined) => {
  const value = normalise(city ?? "");
  return value === "bangalore" ? "bengaluru" : value;
};

/** Great-circle distance in kilometres, or null when either place has no coordinates. */
export function distanceKm(a: { lat?: number | null; lng?: number | null }, b: { lat?: number | null; lng?: number | null }): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}

type Candidate = {
  card: Omit<NetworkMatchCard, "reason">;
  specialities: Set<string>;
  cityKey: string;
  /** normalised state, for places with no coordinates */
  stateKey?: string;
  km: number | null;
  lat?: number | null;
  lng?: number | null;
  /** normalised names the provider itself lists (treatments, departments) */
  offered?: Set<string>;
};

/** Sort key, best first. Exported for the tests. */
export function compareCandidates(
  a: { sameCity: boolean; sameState?: boolean; km: number | null; fit: number; years: number; yearsGap?: number | null; rating: number | null; tier: string | null },
  b: typeof a,
): number {
  // no coordinates: a place in the same state still counts as near, one in another state as far
  const reach = (item: typeof a) => item.km ?? (item.sameState ? 500 : 1e9);
  return (
    Number(b.sameCity) - Number(a.sameCity) ||
    reach(a) - reach(b) ||
    b.fit - a.fit ||
    // when the experience of the doctor asked for is known, the closest in years comes first
    (a.yearsGap ?? 0) - (b.yearsGap ?? 0) ||
    b.years - a.years ||
    (b.rating ?? 0) - (a.rating ?? 0) ||
    tierRank(a.tier) - tierRank(b.tier)
  );
}

type Viewer = { city: string | null; state?: string | null; years?: number | null; lat?: number | null; lng?: number | null; specialities: Set<string>; weights?: Map<string, number> };

function rank(candidates: Candidate[], viewer: Viewer, index: SpecialityIndex, limit: number, treatment?: string): NetworkMatchCard[] {
  const viewerCity = cityKey(viewer.city);
  const viewerState = normalise(viewer.state ?? "");
  const weight = (id: string) => viewer.weights?.get(id) ?? 1;
  const scored = candidates
    .map((candidate) => {
      // the speciality that matters most comes first: it is the one named on the card
      const shared = [...candidate.specialities].filter((id) => viewer.specialities.has(id)).sort((a, b) => weight(b) - weight(a));
      // a hospital that itself lists the treatment outranks one that only has its speciality
      const exact = !!treatment && !!candidate.offered?.has(normalise(treatment));
      const fit = shared.reduce((sum, id) => sum + weight(id), 0) + (exact ? 100 : 0);
      const sameState = !!viewerState && candidate.stateKey === viewerState;
      const yearsGap = viewer.years != null && candidate.card.yearsOfExperience != null ? Math.abs(candidate.card.yearsOfExperience - viewer.years) : null;
      return { candidate, shared, exact, fit, sameCity: !!viewerCity && candidate.cityKey === viewerCity, sameState, yearsGap };
    })
    // someone must be a real match: a shared speciality, or (treatment pages) already filtered by the caller
    .filter((item) => treatment || item.shared.length > 0);

  scored.sort((a, b) =>
    compareCandidates(
      { sameCity: a.sameCity, sameState: a.sameState, yearsGap: a.yearsGap, km: a.candidate.km, fit: a.fit, years: a.candidate.card.yearsOfExperience ?? 0, rating: a.candidate.card.rating, tier: a.candidate.card.tier },
      { sameCity: b.sameCity, sameState: b.sameState, yearsGap: b.yearsGap, km: b.candidate.km, fit: b.fit, years: b.candidate.card.yearsOfExperience ?? 0, rating: b.candidate.card.rating, tier: b.candidate.card.tier },
    ),
  );

  return scored.slice(0, limit).map(({ candidate, shared, sameCity, exact, sameState }) => {
    const speciality = index.titles.get(shared[0] ?? "") ?? candidate.card.speciality ?? "";
    const reason: MatchReason = treatment && exact
      ? { kind: "treatment", treatment, city: candidate.card.city }
      : sameCity
        ? { kind: "speciality-city", speciality, city: candidate.card.city }
        : candidate.km !== null
          ? { kind: "speciality-near", speciality, city: candidate.card.city, km: candidate.km }
          : { kind: "speciality", speciality, city: candidate.card.city };
    return { ...candidate.card, speciality: speciality || candidate.card.speciality, reason, km: candidate.km, sameState };
  });
}

// ── Loading network providers ─────────────────────────────────────────────────

const networkWhere = and(eq(providerAgreements.status, "accepted"), isNotNull(providerAgreements.tierCode), domesticScope());

async function loadNetworkHospitals(db: Db, index: SpecialityIndex, excludeId?: string): Promise<Candidate[]> {
  const rows = await db
    .select({
      id: hospitals.id, slug: hospitals.slug, name: hospitals.name, city: hospitals.city, state: hospitals.state, specialties: hospitals.specialties,
      rating: hospitals.rating, reviewCount: hospitals.reviewCount, latitude: hospitals.latitude, longitude: hospitals.longitude,
      tier: providerAgreements.tierCode,
    })
    .from(hospitals)
    .innerJoin(providerAgreements, eq(providerAgreements.hospitalId, hospitals.id))
    .where(and(networkWhere, eq(hospitals.isActive, true), eq(hospitals.isPrivate, true), excludeId ? ne(hospitals.id, excludeId) : undefined))
    .limit(200);

  // a hospital with two agreements appears once, with its best tier
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const held = best.get(row.id);
    if (!held || tierRank(row.tier) < tierRank(held.tier)) best.set(row.id, row);
  }

  return [...best.values()].map((row) => {
    const names = Array.isArray(row.specialties) ? row.specialties : [];
    const specialities = resolveSpecialities(names, index);
    // main procedures: the listed names that are treatments or procedures in the approved map
    const procedures = names.filter((name) => index.byItem.has(normalise(name)) && !index.byTitle.has(normalise(name))).slice(0, 3);
    return {
      specialities,
      cityKey: cityKey(row.city),
      stateKey: normalise(row.state ?? ""),
      km: null,
      offered: new Set(names.map(normalise)),
      card: {
        kind: "hospital" as const,
        id: row.id,
        name: row.name,
        url: `/hospitals/${row.slug}`,
        city: row.city ?? "",
        speciality: null,
        yearsOfExperience: null,
        rating: row.reviewCount >= MIN_REVIEWS_FOR_RATING && row.rating > 0 ? row.rating : null,
        reviewCount: row.reviewCount,
        tier: row.tier,
        hospitalName: null,
        languages: [],
        procedures,
      },
      lat: row.latitude,
      lng: row.longitude,
    };
  });
}

/** Network hospitals that fit a page about a hospital (its city and departments) or a treatment. */
export async function networkHospitalMatches(
  db: Db,
  input: { hospitalId?: string; city: string | null; state?: string | null; latitude?: number | null; longitude?: number | null; departments: string[]; limit?: number },
): Promise<NetworkMatchCard[]> {
  const index = await loadSpecialityIndex(db);
  const weights = specialityWeights(input.departments, index);
  const viewer: Viewer = { city: input.city, state: input.state, lat: input.latitude, lng: input.longitude, specialities: new Set(weights.keys()), weights };
  if (viewer.specialities.size === 0) return [];
  const candidates = await loadNetworkHospitals(db, index, input.hospitalId);
  for (const candidate of candidates) {
    candidate.km = distanceKm({ lat: viewer.lat, lng: viewer.lng }, { lat: candidate.lat, lng: candidate.lng });
  }
  return rank(candidates, viewer, index, input.limit ?? 3);
}

/** Network doctors with the same speciality as the doctor viewed, nearest first. */
export async function networkDoctorMatches(
  db: Db,
  input: { doctorId?: string; city: string | null; state?: string | null; latitude?: number | null; longitude?: number | null; years?: number | null; specialization: string | null; limit?: number },
): Promise<NetworkMatchCard[]> {
  const index = await loadSpecialityIndex(db);
  const viewer: Viewer = { city: input.city, state: input.state, years: input.years, lat: input.latitude, lng: input.longitude, specialities: resolveSpecialities([input.specialization], index) };
  if (viewer.specialities.size === 0) return [];

  const rows = await db
    .select({
      id: doctors.id, slug: doctors.slug, name: doctors.fullName, specialization: doctors.specialization, languages: doctors.languages,
      years: doctors.yearsOfExperience, rating: doctors.rating, reviewCount: doctors.reviewCount,
      hospitalName: hospitals.name, hospitalCity: hospitals.city, hospitalState: hospitals.state, lat: hospitals.latitude, lng: hospitals.longitude, tier: providerAgreements.tierCode,
    })
    .from(doctors)
    .innerJoin(doctorHospitalAffiliations, eq(doctorHospitalAffiliations.doctorId, doctors.id))
    .innerJoin(hospitals, eq(hospitals.id, doctorHospitalAffiliations.hospitalId))
    .innerJoin(providerAgreements, eq(providerAgreements.hospitalId, hospitals.id))
    .where(and(
      networkWhere,
      eq(doctors.isActive, true),
      eq(hospitals.isActive, true),
      eq(doctorHospitalAffiliations.isActive, true),
      eq(doctorHospitalAffiliations.affiliationStatus, "active"),
      input.doctorId ? ne(doctors.id, input.doctorId) : undefined,
    ))
    .orderBy(desc(doctors.rating))
    .limit(600);

  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const held = best.get(row.id);
    if (!held || tierRank(row.tier) < tierRank(held.tier)) best.set(row.id, row);
  }

  const candidates: Candidate[] = [...best.values()].map((row) => ({
    specialities: resolveSpecialities([row.specialization], index),
    cityKey: cityKey(row.hospitalCity),
    stateKey: normalise(row.hospitalState ?? ""),
    km: distanceKm({ lat: viewer.lat, lng: viewer.lng }, { lat: row.lat, lng: row.lng }),
    card: {
      kind: "doctor" as const,
      id: row.id,
      name: row.name,
      url: `/doctors/${row.slug}`,
      city: row.hospitalCity ?? "",
      speciality: row.specialization,
      yearsOfExperience: row.years,
      rating: row.reviewCount >= MIN_REVIEWS_FOR_RATING && row.rating > 0 ? row.rating : null,
      reviewCount: row.reviewCount,
      tier: row.tier,
      hospitalName: row.hospitalName,
      languages: Array.isArray(row.languages) ? row.languages.slice(0, 3) : [],
      procedures: [],
    },
  }));
  return rank(candidates, viewer, index, input.limit ?? 3);
}

/** Network hospitals that offer a treatment (by its speciality), in the patient's city first when known. */
export async function networkHospitalsForTreatment(
  db: Db,
  input: { treatmentId: string; treatmentTitle: string; city?: string | null; limit?: number },
): Promise<NetworkMatchCard[]> {
  const index = await loadSpecialityIndex(db);
  const speciality = index.byItem.get(normalise(input.treatmentTitle)) ?? null;
  if (!speciality) return [];
  const candidates = (await loadNetworkHospitals(db, index)).filter((candidate) => candidate.specialities.has(speciality));
  return rank(candidates, { city: input.city ?? null, specialities: new Set([speciality]) }, index, input.limit ?? 3, input.treatmentTitle);
}

/** The speciality (from the approved map) that a treatment, procedure or test belongs to, or null. */
export async function specialityOfTreatment(db: Db, treatmentTitle: string): Promise<string | null> {
  const index = await loadSpecialityIndex(db);
  const id = index.byItem.get(normalise(treatmentTitle));
  return id ? index.titles.get(id) ?? null : null;
}
