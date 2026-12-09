/** SEO keyword review (plan item 15): rules, suggestions, approval cap, undo, and what pages may use. */
import { createClient } from "@libsql/client";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { seoKeywords } from "@/db/schema";
import { buildLandingIndex } from "@/lib/landing";
import { buildSpecialityIndex } from "@/lib/network-match";
import { MAX_APPROVED_PER_PAGE, approvedFor, buildSuggestions, decide, listKeywords, phraseProblem, saveSuggestions } from "@/lib/seo-keyword-review";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  await client.execute(`CREATE TABLE seo_keywords (${Object.values(getTableColumns(seoKeywords)).map((c) => `"${c.name}"`).join(", ")})`);
  await client.execute(`CREATE UNIQUE INDEX seo_keywords_unique_idx ON seo_keywords (phrase, speciality_slug, city_slug, used_in, language)`);
});

const landing = buildLandingIndex(
  {
    hospitals: ["a", "b", "c"].map((id) => ({ id, name: `H ${id}`, slug: id, city: "Pune", specialties: ["Cardiology"], rating: 0, reviewCount: 0 })),
    doctors: [],
    networkHospitals: new Set(),
    networkDoctors: new Set(),
  },
  buildSpecialityIndex([{ id: "s1", type: "specialty", title: "Cardiology" }], []),
);

describe("what a phrase may say", () => {
  it("allows short plain phrases and refuses links, symbols, promises and stuffing", () => {
    expect(phraseProblem("heart specialist in Pune")).toBeNull();
    expect(phraseProblem("women's health doctor in Pune")).toBeNull();
    expect(phraseProblem("ab")).toMatch(/short/);
    expect(phraseProblem("see https://example.com now")).toMatch(/links/);
    expect(phraseProblem("heart <b>doctor</b>")).toMatch(/links|symbols/);
    expect(phraseProblem("guaranteed heart cure in Pune")).toMatch(/promises/);
    expect(phraseProblem("one two three four five six seven eight nine")).toMatch(/at most/);
    expect(phraseProblem("x".repeat(61))).toMatch(/60/);
  });
});

describe("suggestions", () => {
  it("come from real pages only, with the search count as evidence, and are stored once", async () => {
    const suggestions = buildSuggestions(landing, [{ specialityKey: "cardiology", citySlug: "pune", count: 142 }, { specialityKey: "cardiology", citySlug: "nowhere", count: 5 }]);
    expect(suggestions.every((s) => s.specialitySlug === "cardiology" && s.citySlug === "pune")).toBe(true);
    expect(suggestions.map((s) => s.phrase)).toContain("heart specialist in Pune");
    expect(suggestions[0].evidence).toBe("142 searches in the last 30 days");
    expect(suggestions.every((s) => !phraseProblem(s.phrase))).toBe(true);

    const first = await saveSuggestions(db, suggestions);
    expect(first).toBe(suggestions.length);
    expect(await saveSuggestions(db, suggestions)).toBe(0);
    expect((await listKeywords(db, "suggested")).items).toHaveLength(suggestions.length);
  });
});

describe("decisions", () => {
  const seed = async (n: number) => {
    for (let i = 0; i < n; i++) await db.insert(seoKeywords).values({ phrase: `cardiology phrase ${i}`, specialitySlug: "cardiology", citySlug: "pune", usedIn: "related" });
    return (await listKeywords(db, "suggested", 100)).items.map((r: { id: string }) => r.id);
  };

  it("approves, rejects and undoes, recording who decided", async () => {
    const [a, b] = await seed(2);
    expect((await decide(db, { action: "approve", ids: [a] }, "u1")).changed).toBe(1);
    expect((await decide(db, { action: "reject", ids: [b] }, "u1")).changed).toBe(1);
    expect((await listKeywords(db, "approved")).items[0].decidedBy).toBe("u1");
    await decide(db, { action: "undo", ids: [a] }, "u1");
    expect((await listKeywords(db, "approved")).items).toHaveLength(0);
    expect((await listKeywords(db, "suggested")).items.find((r) => r.id === a)!.decidedBy).toBeNull();
  });

  it("stops at the approved cap per page", async () => {
    const ids = await seed(MAX_APPROVED_PER_PAGE + 2);
    const result = await decide(db, { action: "approve", ids }, "u1");
    expect(result.changed).toBe(MAX_APPROVED_PER_PAGE);
    expect(result.skipped).toHaveLength(2);
    expect(result.skipped[0].reason).toMatch(/approved for this page/);
  });

  it("checks an edited phrase again and sends it back for approval", async () => {
    const [a] = await seed(1);
    await decide(db, { action: "approve", ids: [a] }, "u1");
    expect((await decide(db, { action: "edit", id: a, phrase: "cure for heart disease" }, "u1")).skipped[0].reason).toMatch(/promises/);
    await decide(db, { action: "edit", id: a, phrase: "heart doctor in Pune" }, "u1");
    expect((await listKeywords(db, "approved")).items).toHaveLength(0);
    expect((await listKeywords(db, "suggested")).items[0].phrase).toBe("heart doctor in Pune");
  });
});

describe("what a page may use", () => {
  it("uses only approved phrases for its own page, and nothing at all if the table is missing", async () => {
    await db.insert(seoKeywords).values([
      { phrase: "Cardiology in Pune", specialitySlug: "cardiology", citySlug: "pune", usedIn: "title", status: "approved" },
      { phrase: "heart specialist in Pune", specialitySlug: "cardiology", citySlug: "pune", usedIn: "related", status: "approved" },
      { phrase: "heart doctor in Pune", specialitySlug: "cardiology", citySlug: "pune", usedIn: "related", status: "suggested" },
      { phrase: "heart specialist in Mumbai", specialitySlug: "cardiology", citySlug: "mumbai", usedIn: "related", status: "approved" },
    ]);
    expect(await approvedFor(db, "cardiology", "pune")).toEqual({ title: "Cardiology in Pune", heading: [], related: ["heart specialist in Pune"] });
    const broken = drizzle(createClient({ url: ":memory:" }));
    expect(await approvedFor(broken, "cardiology", "pune")).toEqual({ title: null, heading: [], related: [] });
  });
});
