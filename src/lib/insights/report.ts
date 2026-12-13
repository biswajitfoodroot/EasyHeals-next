/**
 * Builds the owner/admin insights report from the stored daily figures.
 * Every number comes from our own tables (see store.ts), so the page is fast and never calls Google.
 */
import { sql } from "drizzle-orm";

import { ensureInsightsTables, type InsightsDb, istDay } from "@/lib/insights/store";

type Row = Record<string, unknown>;
const num = (value: unknown) => Number(value ?? 0) || 0;
const str = (value: unknown) => String(value ?? "");
const rate = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export type Period = { start: string; end: string };

/** The last `days` days including today, and the same number of days before that. */
export function reportPeriods(days: number, now: Date): { current: Period; previous: Period } {
  const length = Math.min(Math.max(Math.floor(days), 1), 365);
  return {
    current: { start: istDay(now, -(length - 1)), end: istDay(now) },
    previous: { start: istDay(now, -(2 * length - 1)), end: istDay(now, -length) },
  };
}

export type OverviewNumbers = {
  sessions: number;
  newUsers: number;
  engagementRate: number;
  keyEvents: number;
  avgEngagementSeconds: number;
  searchClicks: number;
  searchImpressions: number;
  searchCtr: number;
  searchPosition: number;
  notFoundVisits: number;
};

const SOURCE_STALE_HOURS = { warn: 26, bad: 50 };

export type Freshness = { source: string; lastOkAt: number | null; hoursAgo: number | null; level: "ok" | "warn" | "bad" | "never"; lastError: string | null };

/** How up to date each source is, from the last successful run. */
export function freshnessLevel(hoursAgo: number | null): Freshness["level"] {
  if (hoursAgo === null) return "never";
  if (hoursAgo <= SOURCE_STALE_HOURS.warn) return "ok";
  if (hoursAgo <= SOURCE_STALE_HOURS.bad) return "warn";
  return "bad";
}

async function overview(db: InsightsDb, period: Period): Promise<OverviewNumbers> {
  const web = (await db.all(sql`
    SELECT COALESCE(SUM(sessions),0) AS sessions, COALESCE(SUM(new_users),0) AS new_users, COALESCE(SUM(engaged_sessions),0) AS engaged,
           COALESCE(SUM(key_events),0) AS key_events, COALESCE(SUM(engagement_seconds),0) AS seconds
    FROM mk_daily_web WHERE day >= ${period.start} AND day <= ${period.end}`)) as Row[];
  const search = (await db.all(sql`
    SELECT COALESCE(SUM(clicks),0) AS clicks, COALESCE(SUM(impressions),0) AS impressions,
           COALESCE(SUM(position * impressions),0) AS weighted
    FROM mk_daily_search WHERE day >= ${period.start} AND day <= ${period.end}`)) as Row[];
  const missing = (await db.all(sql`
    SELECT COALESCE(SUM(hits),0) AS hits FROM mk_not_found WHERE ua_class = 'browser' AND day >= ${period.start} AND day <= ${period.end}`)) as Row[];
  const w = web[0] ?? {};
  const s = search[0] ?? {};
  const sessions = num(w.sessions);
  const impressions = num(s.impressions);
  return {
    sessions,
    newUsers: num(w.new_users),
    engagementRate: rate(num(w.engaged), sessions),
    keyEvents: num(w.key_events),
    avgEngagementSeconds: sessions > 0 ? Math.round(num(w.seconds) / sessions) : 0,
    searchClicks: num(s.clicks),
    searchImpressions: impressions,
    searchCtr: rate(num(s.clicks), impressions),
    searchPosition: impressions > 0 ? Math.round((num(s.weighted) / impressions) * 10) / 10 : 0,
    notFoundVisits: num((missing[0] ?? {}).hits),
  };
}

export async function buildReport(db: InsightsDb, options: { days: number; now?: Date }) {
  const now = options.now ?? new Date();
  await ensureInsightsTables(db);
  const { current, previous } = reportPeriods(options.days, now);
  const between = sql`day >= ${current.start} AND day <= ${current.end}`;

  const [now1, before1] = await Promise.all([overview(db, current), overview(db, previous)]);

  const sources = ((await db.all(sql`
    SELECT source, medium, SUM(sessions) AS sessions, SUM(engaged_sessions) AS engaged, SUM(key_events) AS key_events, SUM(new_users) AS new_users
    FROM mk_daily_web WHERE ${between} GROUP BY source, medium ORDER BY sessions DESC LIMIT 15`)) as Row[]).map((r) => ({
    source: str(r.source), medium: str(r.medium), sessions: num(r.sessions), newUsers: num(r.new_users), keyEvents: num(r.key_events), engagementRate: rate(num(r.engaged), num(r.sessions)),
  }));

  const campaigns = ((await db.all(sql`
    SELECT source, medium, campaign, SUM(sessions) AS sessions, SUM(engaged_sessions) AS engaged, SUM(key_events) AS key_events
    FROM mk_daily_web WHERE ${between} AND campaign NOT IN ('(not set)', '(direct)', '(organic)', '') GROUP BY source, medium, campaign ORDER BY sessions DESC LIMIT 15`)) as Row[]).map((r) => ({
    source: str(r.source), medium: str(r.medium), campaign: str(r.campaign), sessions: num(r.sessions), keyEvents: num(r.key_events), engagementRate: rate(num(r.engaged), num(r.sessions)),
  }));

  const landing = ((await db.all(sql`
    SELECT landing_page, SUM(sessions) AS sessions, SUM(engaged_sessions) AS engaged, SUM(key_events) AS key_events
    FROM mk_daily_landing WHERE ${between} GROUP BY landing_page ORDER BY sessions DESC LIMIT 15`)) as Row[]).map((r) => ({
    page: str(r.landing_page), sessions: num(r.sessions), keyEvents: num(r.key_events), engagementRate: rate(num(r.engaged), num(r.sessions)),
    // a page many people land on and leave: the first place to improve
    bounceRate: Math.round((100 - rate(num(r.engaged), num(r.sessions))) * 10) / 10,
  }));

  const devices = ((await db.all(sql`
    SELECT device, SUM(sessions) AS sessions, SUM(engaged_sessions) AS engaged FROM mk_daily_web WHERE ${between} GROUP BY device ORDER BY sessions DESC LIMIT 6`)) as Row[]).map((r) => ({
    device: str(r.device), sessions: num(r.sessions), engagementRate: rate(num(r.engaged), num(r.sessions)),
  }));

  const countries = ((await db.all(sql`
    SELECT country, SUM(sessions) AS sessions, SUM(engaged_sessions) AS engaged FROM mk_daily_web WHERE ${between} GROUP BY country ORDER BY sessions DESC LIMIT 10`)) as Row[]).map((r) => ({
    country: str(r.country), sessions: num(r.sessions), engagementRate: rate(num(r.engaged), num(r.sessions)),
  }));

  const pages = ((await db.all(sql`
    SELECT page_path, SUM(views) AS views, SUM(engagement_seconds) AS seconds FROM mk_daily_pages WHERE ${between} GROUP BY page_path ORDER BY views DESC LIMIT 15`)) as Row[]).map((r) => ({
    page: str(r.page_path), views: num(r.views), avgSecondsPerView: num(r.views) > 0 ? Math.round(num(r.seconds) / num(r.views)) : 0,
  }));

  const queries = ((await db.all(sql`
    SELECT query, SUM(clicks) AS clicks, SUM(impressions) AS impressions, SUM(position * impressions) AS weighted
    FROM mk_daily_search WHERE ${between} AND query <> '' GROUP BY query ORDER BY clicks DESC, impressions DESC LIMIT 20`)) as Row[]).map((r) => ({
    query: str(r.query), clicks: num(r.clicks), impressions: num(r.impressions), ctr: rate(num(r.clicks), num(r.impressions)),
    position: num(r.impressions) > 0 ? Math.round((num(r.weighted) / num(r.impressions)) * 10) / 10 : 0,
  }));

  const searchPages = ((await db.all(sql`
    SELECT page, SUM(clicks) AS clicks, SUM(impressions) AS impressions FROM mk_daily_search WHERE ${between} AND page <> '' GROUP BY page ORDER BY clicks DESC, impressions DESC LIMIT 15`)) as Row[]).map((r) => ({
    page: str(r.page), clicks: num(r.clicks), impressions: num(r.impressions), ctr: rate(num(r.clicks), num(r.impressions)),
  }));

  const notFound = ((await db.all(sql`
    SELECT path, SUM(hits) AS hits, SUM(CASE WHEN ua_class = 'browser' THEN hits ELSE 0 END) AS people,
           (SELECT referrer_host FROM mk_not_found n2 WHERE n2.path = mk_not_found.path AND n2.referrer_host <> '' AND ${between} GROUP BY referrer_host ORDER BY SUM(hits) DESC LIMIT 1) AS top_referrer
    FROM mk_not_found WHERE ${between} GROUP BY path ORDER BY people DESC, hits DESC LIMIT 20`)) as Row[]).map((r) => ({
    path: str(r.path), hits: num(r.hits), people: num(r.people), topReferrer: str(r.top_referrer),
  }));

  const sync = await syncStatus(db, now);

  return { generatedAt: now.toISOString(), days: options.days, period: current, previousPeriod: previous, overview: { current: now1, previous: before1 }, sources, campaigns, landing, devices, countries, pages, queries, searchPages, notFound, sync };
}

export async function syncStatus(db: InsightsDb, now: Date) {
  const freshness: Freshness[] = [];
  for (const source of ["ga4", "search_console"]) {
    const ok = ((await db.all(sql`SELECT MAX(finished_at) AS at FROM mk_sync_runs WHERE source = ${source} AND status = 'ok'`)) as Row[])[0];
    const failed = ((await db.all(sql`SELECT error FROM mk_sync_runs WHERE source = ${source} AND status = 'failed' ORDER BY started_at DESC LIMIT 1`)) as Row[])[0];
    const lastOkAt = ok?.at ? num(ok.at) : null;
    const hoursAgo = lastOkAt ? Math.round(((now.getTime() - lastOkAt) / 3_600_000) * 10) / 10 : null;
    // an old failure only matters while the source is still behind
    const level = freshnessLevel(hoursAgo);
    freshness.push({ source, lastOkAt, hoursAgo, level, lastError: level === "ok" ? null : failed?.error ? str(failed.error) : null });
  }
  const runs = ((await db.all(sql`SELECT source, window_start, window_end, started_at, finished_at, status, rows, error FROM mk_sync_runs ORDER BY started_at DESC LIMIT 12`)) as Row[]).map((r) => ({
    source: str(r.source), windowStart: str(r.window_start), windowEnd: str(r.window_end), startedAt: num(r.started_at), finishedAt: r.finished_at ? num(r.finished_at) : null, status: str(r.status), rows: num(r.rows), error: r.error ? str(r.error) : null,
  }));
  return { freshness, runs };
}

export type InsightsReport = Awaited<ReturnType<typeof buildReport>>;
