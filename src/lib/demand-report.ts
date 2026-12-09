/**
 * Monthly demand report (plan item 20): what patients search for, by speciality and city, set against
 * the pages and the network providers EasyHeals has. Counts only; the report never reads anyone's words.
 * It ranks where a new page or a new network partner would meet the most demand.
 */
import { and, gte, lt, sql } from "drizzle-orm";

import { searchLogs } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { citySlug, type LandingIndex } from "@/lib/landing";

type Db = typeof AppDb;

const DAY = 24 * 60 * 60 * 1000;

// the search engine's own speciality keys, matched to the approved speciality pages (same map as the keyword screen)
const KEY_TO_SLUG: Record<string, string> = {
  cardiology: "cardiology", ortho: "orthopaedics", neurology: "neurology", oncology: "oncology", gastro: "gastroenterology", dermatology: "dermatology",
  psychiatry: "psychiatry", urology: "urology", ent: "ent", ophthalmology: "ophthalmology", nephrology: "nephrology", endocrinology: "endocrinology",
  pulmonology: "pulmonology", rheumatology: "rheumatology", maternity: "gynaecology",
};

export type DemandCount = { key: string; city: string; count: number };

export type DemandStatus = "gap" | "no-network" | "no-page" | "covered";

export type DemandRow = {
  speciality: string;
  city: string;
  searches: number;
  previous: number;
  change: number;
  hasPage: boolean;
  networkProviders: number;
  status: DemandStatus;
};

const STATUS_ORDER: Record<DemandStatus, number> = { gap: 0, "no-network": 1, "no-page": 2, covered: 3 };

/**
 * gap: people search, and there are no providers at all (no page); no-network: a page exists but no network provider;
 * no-page: network providers exist but the pair has no page yet; covered: page and network providers.
 */
export function buildDemandReport(current: DemandCount[], previous: DemandCount[], landing: LandingIndex, minSearches = 1): DemandRow[] {
  const prior = new Map<string, number>();
  for (const row of previous) prior.set(`${row.key}|${citySlug(row.city)}`, (prior.get(`${row.key}|${citySlug(row.city)}`) ?? 0) + row.count);

  const merged = new Map<string, DemandCount>();
  for (const row of current) {
    const k = `${row.key}|${citySlug(row.city)}`;
    merged.set(k, { key: row.key, city: merged.get(k)?.city ?? row.city, count: (merged.get(k)?.count ?? 0) + row.count });
  }

  const rows: DemandRow[] = [];
  for (const [k, row] of merged) {
    if (row.count < minSearches) continue;
    const slug = KEY_TO_SLUG[row.key];
    const page = slug ? landing.pages.get(`${slug}/${citySlug(row.city)}`) : undefined;
    const networkProviders = page?.networkCount ?? 0;
    const status: DemandStatus = !page ? (slug ? "gap" : "no-page") : networkProviders === 0 ? "no-network" : "covered";
    const before = prior.get(k) ?? 0;
    rows.push({
      speciality: slug ? (landing.specialities.get(slug) ?? row.key) : row.key,
      city: page?.city ?? row.city,
      searches: row.count,
      previous: before,
      change: row.count - before,
      hasPage: !!page,
      networkProviders,
      status,
    });
  }
  return rows.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.searches - a.searches);
}

async function counts(db: Db, from: Date, to: Date): Promise<DemandCount[]> {
  const rows = await db
    .select({ key: searchLogs.detectedIntent, city: searchLogs.city, count: sql<number>`count(*)` })
    .from(searchLogs)
    .where(and(gte(searchLogs.createdAt, from), lt(searchLogs.createdAt, to)))
    .groupBy(searchLogs.detectedIntent, searchLogs.city);
  return rows.filter((r) => r.key && r.city).map((r) => ({ key: r.key as string, city: r.city as string, count: Number(r.count) }));
}

/** Searches in the last 30 days and in the 30 days before, by speciality and city. */
export async function loadDemandCounts(db: Db, now = Date.now()): Promise<{ current: DemandCount[]; previous: DemandCount[] }> {
  const [current, previous] = await Promise.all([
    counts(db, new Date(now - 30 * DAY), new Date(now + 1000)),
    counts(db, new Date(now - 60 * DAY), new Date(now - 30 * DAY)),
  ]);
  return { current, previous };
}

const csvCell = (value: string | number | boolean) => (typeof value === "number" ? String(value) : `"${String(value).replace(/"/g, '""')}"`);

/** The report as CSV for a spreadsheet; no patient text in it, only counts. */
export function demandCsv(rows: DemandRow[]): string {
  const head = ["Speciality", "City", "Searches (30 days)", "Previous 30 days", "Change", "Page exists", "Network providers", "Status"];
  return [head, ...rows.map((r) => [r.speciality, r.city, r.searches, r.previous, r.change, r.hasPage ? "yes" : "no", r.networkProviders, r.status])]
    .map((line) => line.map(csvCell).join(","))
    .join("\n");
}
