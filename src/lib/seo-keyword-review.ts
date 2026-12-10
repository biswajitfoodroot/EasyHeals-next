/**
 * SEO keyword review (plan item 15).
 *
 * Phrases are suggested from what people search for (speciality and city counts only, never their own
 * words) and from fixed wording variants of real specialities and cities. Nothing appears on a page until
 * the owner or an admin approves it; every decision is audit-logged by the caller and can be undone.
 * Approved phrases are read from the database, so they go live at the next hourly page refresh without a release.
 */
import { and, desc, eq, gte, like, or, sql } from "drizzle-orm";

import { searchLogs, seoKeywords } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import type { LandingIndex } from "@/lib/landing";

type Db = typeof AppDb;

export const USED_IN = ["title", "heading", "related"] as const;
export type UsedIn = (typeof USED_IN)[number];
export type KeywordStatus = "suggested" | "approved" | "rejected";

/** Approved phrases per page, so a page never looks keyword-stuffed. */
export const MAX_APPROVED_PER_PAGE = 5;
const MAX_WORDS = 8;
const DEMAND_DAYS = 30;

// medical promises and superlatives that a page must never make
const BANNED = /\b(cure|cures|cured|guarantee|guaranteed|100\s*%|miracle|permanent(ly)?|no\.?\s*1|number\s*one|free\s+treatment|lowest\s+price|cheapest)\b/i;

/** Why a phrase is not allowed, or null when it is. */
export function phraseProblem(phrase: string): string | null {
  const text = phrase.trim().replace(/\s+/g, " ");
  if (text.length < 3) return "The phrase is too short";
  if (text.length > 60) return "The phrase is longer than 60 characters";
  if (text.split(" ").length > MAX_WORDS) return `Use at most ${MAX_WORDS} words`;
  if (/https?:|www\.|[<>{}[\]\\|@]|\.com\b|\.in\b/i.test(text)) return "No web links or symbols";
  if (!/^[\p{L}\p{N} &'’-]+$/u.test(text)) return "Letters, numbers, spaces, & and - only";
  if (BANNED.test(text)) return "No medical promises such as cure or guaranteed";
  return null;
}

export const cleanPhrase = (phrase: string) => phrase.trim().replace(/\s+/g, " ");

// Everyday wording for a speciality, so "heart specialist in Pune" sits next to "cardiologist in Pune".
const EVERYDAY: Record<string, string[]> = {
  cardiology: ["heart specialist", "cardiologist"],
  orthopaedics: ["bone specialist", "orthopaedic doctor"],
  neurology: ["brain and nerve specialist", "neurologist"],
  oncology: ["cancer specialist", "oncologist"],
  dermatology: ["skin specialist", "dermatologist"],
  gastroenterology: ["stomach specialist", "gastroenterologist"],
  gynaecology: ["women's health doctor", "gynaecologist"],
  urology: ["urologist", "kidney and urinary specialist"],
  nephrology: ["kidney specialist", "nephrologist"],
  ophthalmology: ["eye specialist", "eye doctor"],
  paediatrics: ["child specialist", "paediatrician"],
  psychiatry: ["mental health doctor", "psychiatrist"],
  pulmonology: ["lung specialist", "pulmonologist"],
  endocrinology: ["hormone specialist", "endocrinologist"],
  ent: ["ear nose and throat doctor", "ENT specialist"],
};

// the search engine's own speciality keys, matched to the approved speciality pages
const KEY_TO_SLUG: Record<string, string> = {
  cardiology: "cardiology", ortho: "orthopaedics", neurology: "neurology", oncology: "oncology", gastro: "gastroenterology", dermatology: "dermatology",
  psychiatry: "psychiatry", urology: "urology", ent: "ent", ophthalmology: "ophthalmology", nephrology: "nephrology", endocrinology: "endocrinology",
  pulmonology: "pulmonology", rheumatology: "rheumatology", maternity: "gynaecology",
};

export type Demand = { specialityKey: string; citySlug: string; count: number };
export type Suggestion = { phrase: string; specialitySlug: string; citySlug: string; usedIn: UsedIn; source: "demand" | "variant"; evidence: string; evidenceCount: number };

/**
 * Suggestions for every real landing page: everyday wording variants of its speciality, with the
 * number of searches behind it when people searched for that speciality in that city.
 */
export function buildSuggestions(landing: LandingIndex, demand: Demand[], days = DEMAND_DAYS): Suggestion[] {
  const searches = new Map<string, number>();
  for (const row of demand) {
    const slug = KEY_TO_SLUG[row.specialityKey];
    if (slug) searches.set(`${slug}/${row.citySlug}`, (searches.get(`${slug}/${row.citySlug}`) ?? 0) + row.count);
  }
  const out: Suggestion[] = [];
  for (const page of landing.pages.values()) {
    const count = searches.get(`${page.specialitySlug}/${page.citySlug}`) ?? 0;
    const evidence = count > 0 ? `${count} searches in the last ${days} days` : "No searches counted; wording variant of a real page";
    const base = { specialitySlug: page.specialitySlug, citySlug: page.citySlug, evidence, evidenceCount: count, source: count > 0 ? ("demand" as const) : ("variant" as const) };
    const phrases = [
      { phrase: `${page.speciality} in ${page.city}`, usedIn: "title" as const },
      { phrase: `${page.speciality} hospitals in ${page.city}`, usedIn: "heading" as const },
      ...(EVERYDAY[page.specialitySlug] ?? []).map((word) => ({ phrase: `${word} in ${page.city}`, usedIn: "related" as const })),
    ];
    for (const item of phrases) if (!phraseProblem(item.phrase)) out.push({ ...base, ...item });
  }
  return out;
}

/** Speciality and city counts from the last 30 days of searches; never reads anyone's words. */
export async function loadDemand(db: Db, now = Date.now(), days = DEMAND_DAYS): Promise<Demand[]> {
  const since = new Date(now - days * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ key: searchLogs.detectedIntent, city: searchLogs.city, count: sql<number>`count(*)` })
    .from(searchLogs)
    .where(gte(searchLogs.createdAt, since))
    .groupBy(searchLogs.detectedIntent, searchLogs.city);
  return rows
    .filter((row) => row.key && row.city)
    .map((row) => ({ specialityKey: row.key as string, citySlug: String(row.city).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), count: Number(row.count) }));
}

/** Stores new suggestions; ones already known (in any state) are left alone. Returns how many were new. */
export async function saveSuggestions(db: Db, suggestions: Suggestion[]): Promise<number> {
  let added = 0;
  for (const s of suggestions) {
    const result = await db
      .insert(seoKeywords)
      .values({ phrase: s.phrase, specialitySlug: s.specialitySlug, citySlug: s.citySlug, usedIn: s.usedIn, source: s.source, evidence: s.evidence, evidenceCount: s.evidenceCount })
      .onConflictDoNothing()
      .returning({ id: seoKeywords.id });
    added += result.length;
  }
  return added;
}

export type KeywordRow = typeof seoKeywords.$inferSelect;

export type KeywordFilters = { q?: string; city?: string; speciality?: string; usedIn?: UsedIn };

export async function listKeywords(db: Db, status?: KeywordStatus, limit = 100, offset = 0, filters: KeywordFilters = {}): Promise<{ items: KeywordRow[]; hasMore: boolean }> {
  const q = filters.q?.trim().toLowerCase();
  const rows = await db
    .select()
    .from(seoKeywords)
    .where(and(
      status ? eq(seoKeywords.status, status) : undefined,
      q ? or(like(sql`lower(${seoKeywords.phrase})`, `%${q}%`), like(seoKeywords.citySlug, `%${q}%`), like(seoKeywords.specialitySlug, `%${q}%`)) : undefined,
      filters.city ? eq(seoKeywords.citySlug, filters.city) : undefined,
      filters.speciality ? eq(seoKeywords.specialitySlug, filters.speciality) : undefined,
      filters.usedIn ? eq(seoKeywords.usedIn, filters.usedIn) : undefined,
    ))
    .orderBy(desc(seoKeywords.evidenceCount), seoKeywords.phrase)
    .limit(limit + 1)
    .offset(offset);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

/** The cities and specialities that have phrases with this status, for the filter lists. */
export async function keywordFilterChoices(db: Db, status?: KeywordStatus): Promise<{ cities: string[]; specialities: string[] }> {
  const rows = await db
    .selectDistinct({ city: seoKeywords.citySlug, speciality: seoKeywords.specialitySlug })
    .from(seoKeywords)
    .where(status ? eq(seoKeywords.status, status) : undefined);
  const unique = (values: string[]) => [...new Set(values)].sort();
  return { cities: unique(rows.map((r) => r.city)), specialities: unique(rows.map((r) => r.speciality)) };
}

export type Decision =
  | { action: "approve"; ids: string[] }
  | { action: "reject"; ids: string[] }
  | { action: "undo"; ids: string[] }
  | { action: "edit"; id: string; phrase: string; usedIn?: UsedIn };

/**
 * Applies the owner's decision. Approving stops at the per-page cap (MAX_APPROVED_PER_PAGE); an edited
 * phrase is checked again and goes back to "suggested" so it must be approved after the edit.
 */
export async function decide(db: Db, decision: Decision, userId: string, now = new Date()): Promise<{ changed: number; skipped: { id: string; reason: string }[] }> {
  const skipped: { id: string; reason: string }[] = [];

  if (decision.action === "edit") {
    const phrase = cleanPhrase(decision.phrase);
    const problem = phraseProblem(phrase);
    if (problem) return { changed: 0, skipped: [{ id: decision.id, reason: problem }] };
    const result = await db
      .update(seoKeywords)
      .set({ phrase, ...(decision.usedIn ? { usedIn: decision.usedIn } : {}), status: "suggested", decidedBy: null, decidedAt: null, source: "manual" })
      .where(eq(seoKeywords.id, decision.id))
      .returning({ id: seoKeywords.id });
    return { changed: result.length, skipped };
  }

  let changed = 0;
  for (const id of decision.ids) {
    const [row] = await db.select().from(seoKeywords).where(eq(seoKeywords.id, id)).limit(1);
    if (!row) { skipped.push({ id, reason: "Not found" }); continue; }
    if (decision.action === "approve") {
      const problem = phraseProblem(row.phrase);
      if (problem) { skipped.push({ id, reason: problem }); continue; }
      if (row.status !== "approved") {
        const [{ n }] = await db
          .select({ n: sql<number>`count(*)` })
          .from(seoKeywords)
          .where(and(eq(seoKeywords.specialitySlug, row.specialitySlug), eq(seoKeywords.citySlug, row.citySlug), eq(seoKeywords.status, "approved")));
        if (Number(n) >= MAX_APPROVED_PER_PAGE) { skipped.push({ id, reason: `Already ${MAX_APPROVED_PER_PAGE} approved for this page` }); continue; }
      }
    }
    const status: KeywordStatus = decision.action === "approve" ? "approved" : decision.action === "reject" ? "rejected" : "suggested";
    await db.update(seoKeywords).set({ status, decidedBy: status === "suggested" ? null : userId, decidedAt: status === "suggested" ? null : now }).where(eq(seoKeywords.id, id));
    changed++;
  }
  return { changed, skipped };
}

export type PageKeywords = { title: string | null; heading: string[]; related: string[] };

/** Approved phrases for one page. Any failure (for example the table is not there yet) means no phrases, never a broken page. */
export async function approvedFor(db: Db, specialitySlug: string, citySlug: string, language = "en"): Promise<PageKeywords> {
  try {
    const rows = await db
      .select({ phrase: seoKeywords.phrase, usedIn: seoKeywords.usedIn })
      .from(seoKeywords)
      .where(and(eq(seoKeywords.specialitySlug, specialitySlug), eq(seoKeywords.citySlug, citySlug), eq(seoKeywords.status, "approved"), eq(seoKeywords.language, language)))
      .orderBy(desc(seoKeywords.evidenceCount), seoKeywords.phrase)
      .limit(MAX_APPROVED_PER_PAGE);
    return {
      title: rows.find((r) => r.usedIn === "title")?.phrase ?? null,
      heading: rows.filter((r) => r.usedIn === "heading").map((r) => r.phrase),
      related: rows.filter((r) => r.usedIn === "related").map((r) => r.phrase),
    };
  } catch {
    return { title: null, heading: [], related: [] };
  }
}
