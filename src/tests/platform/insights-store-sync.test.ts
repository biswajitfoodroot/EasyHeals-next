/** Runs the real SQL, sync and report against a temporary in-memory database, with a fake Google. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { safeEventParams } from "@/lib/analytics-events";
import { hasCampaign, mergeAttribution, parseAttribution, type StoredAttribution } from "@/lib/attribution";
import { resetGoogleTokenCache } from "@/lib/insights/google";
import { classifyUserAgent, cleanMissingPath, cleanReferrerHost } from "@/lib/insights/not-found";
import { buildReport, freshnessLevel, reportPeriods } from "@/lib/insights/report";
import { countNotFound, ensureInsightsTables, istDay, type InsightsDb } from "@/lib/insights/store";
import { ga4Day, runInsightsSync } from "@/lib/insights/sync";

const env = {
  GOOGLE_OAUTH_CLIENT_ID: "id", GOOGLE_OAUTH_CLIENT_SECRET: "secret-VALUE", GOOGLE_OAUTH_REFRESH_TOKEN: "refresh-VALUE-1234",
  GA4_PROPERTY_ID: "292977820", GSC_SITE_URL: "sc-domain:easyheals.com",
};
const NOW = new Date("2026-12-13T08:00:00Z"); // 13 Dec, 13:30 in India
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ga = (dims: string[], metrics: number[]) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: metrics.map((m) => ({ value: String(m) })) });

/** A fake Google that answers each GA4 report by the dimensions asked for. */
function fakeGoogle(options: { failGa4?: boolean } = {}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("oauth2.googleapis.com/token")) return reply({ access_token: "access", expires_in: 3600 });
    if (url.includes(":runReport")) {
      if (options.failGa4) return reply({ error: { status: "PERMISSION_DENIED" } }, 403);
      const dims = (JSON.parse(String(init?.body)).dimensions as { name: string }[]).map((d) => d.name);
      if (dims.includes("landingPage") && dims.includes("deviceCategory")) {
        // the network hospital pages report: date, landing page, device, source, medium
        const rows = [
          ga(["20261212", "/hospitals/apollo-kolkata", "mobile", "facebook", "cpc"], [60, 18, 0]),
          ga(["20261212", "/hospitals/apollo-kolkata", "desktop", "google", "organic"], [40, 32, 2]),
          ga(["20261212", "/hospital/fortis-delhi", "mobile", "google", "organic"], [20, 12, 1]),
        ];
        return reply({ rowCount: rows.length, rows });
      }
      if (dims.includes("deviceCategory")) {
        const rows = [
          ga(["20261212", "google", "organic", "(not set)", "mobile", "India", "en-us"], [100, 90, 60, 3, 1200]),
          ga(["20261212", "facebook", "cpc", "bengali-ad", "mobile", "India", "bn"], [50, 48, 20, 5, 400]),
          ga(["20261213", "(direct)", "(none)", "(not set)", "desktop", "India", "en-us"], [10, 8, 9, 0, 300]),
        ];
        return reply({ rowCount: rows.length, rows });
      }
      if (dims.includes("landingPage")) {
        const rows = [ga(["20261212", "/medicaltourism/bn", "facebook", "cpc"], [50, 20, 5]), ga(["20261212", "/", "google", "organic"], [100, 60, 3])];
        return reply({ rowCount: rows.length, rows });
      }
      const rows = [ga(["20261212", "/medicaltourism/bn"], [80, 60, 900]), ga(["20261212", "/"], [120, 100, 1200])];
      return reply({ rowCount: rows.length, rows });
    }
    if (url.includes("searchAnalytics/query")) {
      return reply({ rows: [
        { keys: ["2026-12-11", "medical tourism india", "https://easyheals.com/medicaltourism", "ind", "MOBILE"], clicks: 10, impressions: 200, ctr: 0.05, position: 8 },
        { keys: ["2026-12-11", "knee replacement cost", "https://easyheals.com/treatments", "ind", "DESKTOP"], clicks: 2, impressions: 300, ctr: 0.007, position: 12 },
      ] });
    }
    return reply({}, 404);
  }) as unknown as typeof fetch;
}

let db: InsightsDb;
beforeEach(() => {
  resetGoogleTokenCache();
  db = drizzle(createClient({ url: ":memory:" })) as unknown as InsightsDb;
});

describe("sync and report", () => {
  it("creates the tables safely more than once", async () => {
    await ensureInsightsTables(db);
    await ensureInsightsTables(db);
  });

  it("stores both sources, logs the runs, and reports the figures", async () => {
    const results = await runInsightsSync(db, { days: 5, source: env, fetchImpl: fakeGoogle(), now: NOW });
    expect(results.map((r) => [r.source, r.status])).toEqual([["ga4", "ok"], ["search_console", "ok"]]);

    const report = await buildReport(db, { days: 7, now: NOW });
    expect(report.overview.current).toMatchObject({ sessions: 160, newUsers: 146, keyEvents: 8, searchClicks: 12, searchImpressions: 500 });
    expect(report.overview.current.engagementRate).toBeCloseTo((89 / 160) * 100, 0);
    expect(report.sources[0]).toMatchObject({ source: "google", medium: "organic", sessions: 100 });
    expect(report.campaigns[0]).toMatchObject({ campaign: "bengali-ad", sessions: 50, keyEvents: 5 });
    expect(report.landing[0].page).toBe("/");
    expect(report.queries[0]).toMatchObject({ query: "medical tourism india", clicks: 10, position: 8 });
    expect(report.sync.freshness.every((f) => f.level === "ok")).toBe(true);
    expect(report.sync.runs).toHaveLength(2);
  });

  it("running again replaces the days instead of adding to them", async () => {
    const options = { days: 5, source: env, fetchImpl: fakeGoogle(), now: NOW };
    await runInsightsSync(db, options);
    await runInsightsSync(db, options);
    const report = await buildReport(db, { days: 7, now: NOW });
    expect(report.overview.current.sessions).toBe(160);
    expect(report.overview.current.searchClicks).toBe(12);
  });

  it("one failing source is logged and the other still runs", async () => {
    const results = await runInsightsSync(db, { days: 3, source: env, fetchImpl: fakeGoogle({ failGa4: true }), now: NOW });
    expect(results[0]).toMatchObject({ source: "ga4", status: "failed" });
    expect(results[1]).toMatchObject({ source: "search_console", status: "ok" });
    const report = await buildReport(db, { days: 7, now: NOW });
    const ga4 = report.sync.freshness.find((f) => f.source === "ga4");
    expect(ga4).toMatchObject({ level: "never" });
    expect(ga4?.lastError).toContain("PERMISSION_DENIED");
    expect(JSON.stringify(report)).not.toMatch(/VALUE/);
  });

  it("skips quietly when Google is not set up", async () => {
    const fetchImpl = fakeGoogle();
    const results = await runInsightsSync(db, { source: {}, fetchImpl, now: NOW });
    expect(results.every((r) => r.status === "skipped")).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("counts 404s per address and separates real people from bots", async () => {
    const day = istDay(NOW);
    await countNotFound(db, { day, path: "/old/page", referrerHost: "google.com", uaClass: "browser" });
    await countNotFound(db, { day, path: "/old/page", referrerHost: "google.com", uaClass: "browser" });
    await countNotFound(db, { day, path: "/old/page", referrerHost: "", uaClass: "bot" });
    const report = await buildReport(db, { days: 7, now: NOW });
    expect(report.notFound[0]).toMatchObject({ path: "/old/page", hits: 3, people: 2, topReferrer: "google.com" });
    expect(report.overview.current.notFoundVisits).toBe(2);
  });
});

describe("dates", () => {
  it("uses India time for days", () => {
    expect(istDay(new Date("2026-12-12T20:00:00Z"))).toBe("2026-12-13");
    expect(istDay(new Date("2026-12-12T10:00:00Z"))).toBe("2026-12-12");
  });
  it("builds a period and the one before it", () => {
    expect(reportPeriods(7, NOW)).toEqual({ current: { start: "2026-12-07", end: "2026-12-13" }, previous: { start: "2026-11-30", end: "2026-12-06" } });
  });
  it("reads GA4 dates", () => expect(ga4Day("20261212")).toBe("2026-12-12"));
  it("grades freshness", () => {
    expect([freshnessLevel(null), freshnessLevel(3), freshnessLevel(30), freshnessLevel(60)]).toEqual(["never", "ok", "warn", "bad"]);
  });
});

describe("404 log cleaning", () => {
  it("drops queries and rejects odd values", () => {
    expect(cleanMissingPath("/doctor/x?token=secret#a")).toBe("/doctor/x");
    expect(cleanMissingPath("no-slash")).toBeNull();
    expect(cleanMissingPath(`/${"a".repeat(300)}`)).toBeNull();
    expect(cleanMissingPath("/a\nb")).toBeNull();
    expect(cleanMissingPath(42)).toBeNull();
  });
  it("keeps only another site's host", () => {
    expect(cleanReferrerHost("https://www.google.com/search?q=secret", "easyheals.com")).toBe("www.google.com");
    expect(cleanReferrerHost("https://easyheals.com/x", "easyheals.com")).toBe("");
    expect(cleanReferrerHost("not a url", "easyheals.com")).toBe("");
  });
  it("tells bots from browsers", () => {
    expect(classifyUserAgent("facebookexternalhit/1.1")).toBe("bot");
    expect(classifyUserAgent("Mozilla/5.0 (Linux; Android 10) Chrome/158 Mobile Safari/537.36")).toBe("browser");
    expect(classifyUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe("bot");
    expect(classifyUserAgent(null)).toBe("other");
  });
});

describe("attribution", () => {
  const fresh = (search: string, referrer = "") => parseAttribution(search, referrer, "easyheals.com", "/medicaltourism/bn");
  it("reads tagged links and click ids", () => {
    expect(fresh("?utm_source=facebook&utm_medium=cpc&utm_campaign=bn-ad&utm_content=v1")).toMatchObject({ utmSource: "facebook", utmMedium: "cpc", utmCampaign: "bn-ad", utmContent: "v1" });
    expect(fresh("?fbclid=abc")).toMatchObject({ utmSource: "facebook", utmMedium: "cpc" });
    expect(fresh("?gclid=abc")).toMatchObject({ utmSource: "google", utmMedium: "cpc" });
    expect(fresh("", "https://www.google.com/").referrerHost).toBe("www.google.com");
    expect(fresh("", "https://easyheals.com/x").referrerHost).toBeUndefined();
  });
  it("a later direct visit does not erase the campaign; a new campaign replaces it", () => {
    const day = 86_400_000;
    const stored: StoredAttribution = { utmSource: "facebook", utmMedium: "cpc", utmCampaign: "bn-ad", savedAt: 1_000_000 };
    expect(mergeAttribution(stored, fresh(""), 1_000_000 + day).utmCampaign).toBe("bn-ad");
    expect(mergeAttribution(stored, fresh("?utm_source=google&utm_medium=cpc"), 1_000_000 + day).utmSource).toBe("google");
    expect(hasCampaign(mergeAttribution(stored, fresh(""), 1_000_000 + 31 * day))).toBe(false); // older than 30 days
  });
});

describe("event parameters", () => {
  it("lets only short plain values with allowed names through", () => {
    expect(safeEventParams({ dialog: "visa", language: "bn", step: "contact" })).toEqual({ dialog: "visa", language: "bn", step: "contact" });
    expect(safeEventParams({ dialog: "call me on 9876543210" })).toEqual({});
    expect(safeEventParams({ name: "Asha" } as never)).toEqual({});
    expect(safeEventParams(undefined)).toEqual({});
  });
});
