/**
 * Daily pull of Google Analytics 4 and Search Console figures into our own tables.
 *
 * Safe to run any number of times: each run replaces the dates it covers, never adds to them.
 * Recent days are re-pulled every time because both products restate the last few days.
 * One source failing never stops the other, and every run is logged (see mk_sync_runs).
 */
import {
  type GoogleConfig,
  type Ga4Report,
  type GscRow,
  queryGsc,
  readGoogleConfig,
  runGa4Report,
} from "@/lib/insights/google";
import { ensureInsightsTables, finishRun, type InsightsDb, istDay, replaceWindow, startRun } from "@/lib/insights/store";

type FetchFn = typeof fetch;

export type SyncResult = { source: string; status: "ok" | "failed" | "skipped"; rows: number; error?: string; window?: { start: string; end: string } };

const GA4_PAGE = 10_000;
const GSC_PAGE = 25_000;
const MAX_PAGES = 40;

/** GA4 writes dates as 20261212. */
export const ga4Day = (value: string) => (/^\d{8}$/.test(value) ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` : value);

const text = (value: string | undefined, fallback = "(not set)") => (value && value.trim() ? value.trim().slice(0, 300) : fallback);

/** Every page of one GA4 report. */
async function allGa4Rows(config: GoogleConfig, window: { start: string; end: string }, dimensions: string[], metrics: string[], fetchImpl: FetchFn, landingPageContains?: string): Promise<Ga4Report["rows"]> {
  const rows: Ga4Report["rows"] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const report = await runGa4Report(config, { startDate: window.start, endDate: window.end, dimensions, metrics, limit: GA4_PAGE, offset: page * GA4_PAGE, landingPageContains }, fetchImpl);
    rows.push(...report.rows);
    if (report.rows.length < GA4_PAGE || rows.length >= report.rowCount) break;
  }
  return rows;
}

export async function pullGa4(db: InsightsDb, config: GoogleConfig, window: { start: string; end: string }, fetchImpl: FetchFn = fetch): Promise<number> {
  const web = await allGa4Rows(
    config, window,
    ["date", "sessionSource", "sessionMedium", "sessionCampaignName", "deviceCategory", "country", "language"],
    ["sessions", "newUsers", "engagedSessions", "keyEvents", "userEngagementDuration"],
    fetchImpl,
  );
  const landing = await allGa4Rows(config, window, ["date", "landingPage", "sessionSource", "sessionMedium"], ["sessions", "engagedSessions", "keyEvents"], fetchImpl);
  // network hospital pages (/hospitals, /hospital/...) with device, to show where visitors leave
  const hospital = await allGa4Rows(config, window, ["date", "landingPage", "deviceCategory", "sessionSource", "sessionMedium"], ["sessions", "engagedSessions", "keyEvents"], fetchImpl, "/hospital");
  const pages = await allGa4Rows(config, window, ["date", "pagePath"], ["screenPageViews", "totalUsers", "userEngagementDuration"], fetchImpl);

  let total = 0;
  total += await replaceWindow(
    db, "mk_daily_web",
    ["day", "source", "medium", "campaign", "device", "country", "language", "sessions", "new_users", "engaged_sessions", "key_events", "engagement_seconds"],
    web.map((row) => [ga4Day(row.dimensions[0]), text(row.dimensions[1]), text(row.dimensions[2]), text(row.dimensions[3]), text(row.dimensions[4]), text(row.dimensions[5]), text(row.dimensions[6]), ...row.metrics.slice(0, 5)]),
    window,
  );
  total += await replaceWindow(
    db, "mk_daily_landing",
    ["day", "landing_page", "source", "medium", "sessions", "engaged_sessions", "key_events"],
    landing.map((row) => [ga4Day(row.dimensions[0]), text(row.dimensions[1]), text(row.dimensions[2]), text(row.dimensions[3]), ...row.metrics.slice(0, 3)]),
    window,
  );
  total += await replaceWindow(
    db, "mk_daily_hospital",
    ["day", "landing_page", "device", "source", "medium", "sessions", "engaged_sessions", "key_events"],
    hospital.map((row) => [ga4Day(row.dimensions[0]), text(row.dimensions[1]), text(row.dimensions[2]), text(row.dimensions[3]), text(row.dimensions[4]), ...row.metrics.slice(0, 3)]),
    window,
  );
  total += await replaceWindow(
    db, "mk_daily_pages",
    ["day", "page_path", "views", "users", "engagement_seconds"],
    pages.map((row) => [ga4Day(row.dimensions[0]), text(row.dimensions[1]), ...row.metrics.slice(0, 3)]),
    window,
  );
  return total;
}

export async function pullSearchConsole(db: InsightsDb, config: GoogleConfig, window: { start: string; end: string }, fetchImpl: FetchFn = fetch): Promise<number> {
  const rows: GscRow[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const part = await queryGsc(config, { startDate: window.start, endDate: window.end, dimensions: ["date", "query", "page", "country", "device"], rowLimit: GSC_PAGE, startRow: page * GSC_PAGE }, fetchImpl);
    rows.push(...part);
    if (part.length < GSC_PAGE) break;
  }
  return replaceWindow(
    db, "mk_daily_search",
    ["day", "query", "page", "country", "device", "clicks", "impressions", "position"],
    rows.map((row) => [row.keys[0], text(row.keys[1], ""), text(row.keys[2], ""), text(row.keys[3], ""), text(row.keys[4], ""), row.clicks, row.impressions, Math.round(row.position * 100) / 100]),
    window,
  );
}

const reason = (err: unknown) => (err instanceof Error ? err.message : "unexpected error").slice(0, 200);

/** Runs both pulls. `days` is how many recent days to refresh (3 for the nightly run, up to 90 for a backfill). */
export async function runInsightsSync(
  db: InsightsDb,
  options: { days?: number; source?: Record<string, string | undefined>; fetchImpl?: FetchFn; now?: Date } = {},
): Promise<SyncResult[]> {
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const days = Math.min(Math.max(Math.floor(options.days ?? 3), 1), 90);
  const { config } = readGoogleConfig(options.source ?? process.env);
  if (!config) return [{ source: "ga4", status: "skipped", rows: 0, error: "Google settings are missing" }, { source: "search_console", status: "skipped", rows: 0, error: "Google settings are missing" }];

  await ensureInsightsTables(db);
  const jobs: { source: string; window: { start: string; end: string }; run: (window: { start: string; end: string }) => Promise<number> }[] = [
    { source: "ga4", window: { start: istDay(now, -(days - 1)), end: istDay(now) }, run: (w) => pullGa4(db, config, w, fetchImpl) },
    // Search Console data arrives about two days late
    { source: "search_console", window: { start: istDay(now, -(days + 2)), end: istDay(now, -2) }, run: (w) => pullSearchConsole(db, config, w, fetchImpl) },
  ];

  const results: SyncResult[] = [];
  for (const job of jobs) {
    const runId = await startRun(db, job.source, job.window, now);
    try {
      const rows = await job.run(job.window);
      await finishRun(db, runId, "ok", rows, null, new Date());
      results.push({ source: job.source, status: "ok", rows, window: job.window });
    } catch (err) {
      const error = reason(err);
      await finishRun(db, runId, "failed", 0, error, new Date()).catch(() => undefined);
      results.push({ source: job.source, status: "failed", rows: 0, error, window: job.window });
    }
  }
  return results;
}
