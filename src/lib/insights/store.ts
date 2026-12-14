/**
 * Storage for the owner/admin insights report: daily figures pulled from Google Analytics and Search
 * Console, our own 404 log, and a log of every sync run.
 *
 * Only aggregated figures live here: no names, phone numbers, emails or health details.
 * Days are plain "YYYY-MM-DD" text in India time (IST), so day totals match the platforms' own reports.
 *
 * The tables are created on first use (`CREATE TABLE IF NOT EXISTS`), so no separate migration step is needed.
 */
import type { ResultSet } from "@libsql/client";
import { sql } from "drizzle-orm";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type InsightsDb = BaseSQLiteDatabase<"async", ResultSet, any>;

export const INSIGHTS_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS mk_daily_web (
    day TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL, campaign TEXT NOT NULL,
    device TEXT NOT NULL, country TEXT NOT NULL, language TEXT NOT NULL,
    sessions INTEGER NOT NULL DEFAULT 0, new_users INTEGER NOT NULL DEFAULT 0,
    engaged_sessions INTEGER NOT NULL DEFAULT 0, key_events INTEGER NOT NULL DEFAULT 0,
    engagement_seconds REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (day, source, medium, campaign, device, country, language)
  )`,
  `CREATE TABLE IF NOT EXISTS mk_daily_landing (
    day TEXT NOT NULL, landing_page TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL,
    sessions INTEGER NOT NULL DEFAULT 0, engaged_sessions INTEGER NOT NULL DEFAULT 0, key_events INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, landing_page, source, medium)
  )`,
  `CREATE TABLE IF NOT EXISTS mk_daily_hospital (
    day TEXT NOT NULL, landing_page TEXT NOT NULL, device TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL,
    sessions INTEGER NOT NULL DEFAULT 0, engaged_sessions INTEGER NOT NULL DEFAULT 0, key_events INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, landing_page, device, source, medium)
  )`,
  `CREATE TABLE IF NOT EXISTS mk_daily_pages (
    day TEXT NOT NULL, page_path TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0, users INTEGER NOT NULL DEFAULT 0, engagement_seconds REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (day, page_path)
  )`,
  `CREATE TABLE IF NOT EXISTS mk_daily_search (
    day TEXT NOT NULL, query TEXT NOT NULL, page TEXT NOT NULL, country TEXT NOT NULL, device TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0, impressions INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (day, query, page, country, device)
  )`,
  `CREATE TABLE IF NOT EXISTS mk_not_found (
    day TEXT NOT NULL, path TEXT NOT NULL, referrer_host TEXT NOT NULL, ua_class TEXT NOT NULL,
    hits INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, path, referrer_host, ua_class)
  )`,
  `CREATE TABLE IF NOT EXISTS mk_sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, window_start TEXT NOT NULL, window_end TEXT NOT NULL,
    started_at INTEGER NOT NULL, finished_at INTEGER, status TEXT NOT NULL, rows INTEGER NOT NULL DEFAULT 0, error TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS mk_sync_runs_source_idx ON mk_sync_runs (source, started_at)`,
  `CREATE INDEX IF NOT EXISTS mk_daily_web_day_idx ON mk_daily_web (day)`,
  `CREATE INDEX IF NOT EXISTS mk_daily_search_day_idx ON mk_daily_search (day)`,
];

const ready = new WeakSet<object>();

export async function ensureInsightsTables(db: InsightsDb): Promise<void> {
  if (ready.has(db)) return;
  for (const statement of INSIGHTS_DDL) await db.run(sql.raw(statement));
  ready.add(db);
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** "YYYY-MM-DD" in India time, `offsetDays` days from `now` (negative = past). */
export function istDay(now: Date, offsetDays = 0): string {
  return new Date(now.getTime() + IST_OFFSET_MS + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

const CHUNK = 80;

/** Replaces one date window of a table: deletes the window, then inserts the fresh rows. Rerunning never doubles. */
export async function replaceWindow(
  db: InsightsDb,
  table: string,
  columns: string[],
  rows: (string | number)[][],
  window: { start: string; end: string },
): Promise<number> {
  await db.run(sql`DELETE FROM ${sql.raw(table)} WHERE day >= ${window.start} AND day <= ${window.end}`);
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    const values = part.map((row) => sql`(${sql.join(row.map((value) => sql`${value}`), sql`, `)})`);
    await db.run(sql`INSERT OR REPLACE INTO ${sql.raw(table)} (${sql.raw(columns.join(", "))}) VALUES ${sql.join(values, sql`, `)}`);
  }
  return rows.length;
}

export async function startRun(db: InsightsDb, source: string, window: { start: string; end: string }, now: Date): Promise<number> {
  const result = await db.run(
    sql`INSERT INTO mk_sync_runs (source, window_start, window_end, started_at, status) VALUES (${source}, ${window.start}, ${window.end}, ${now.getTime()}, 'running')`,
  );
  return Number((result as unknown as { lastInsertRowid?: bigint | number }).lastInsertRowid ?? 0);
}

export async function finishRun(db: InsightsDb, id: number, status: "ok" | "failed", rows: number, error: string | null, now: Date): Promise<void> {
  await db.run(sql`UPDATE mk_sync_runs SET finished_at = ${now.getTime()}, status = ${status}, rows = ${rows}, error = ${error} WHERE id = ${id}`);
}

/** One 404 seen by a browser: counted per day, path, referring host and visitor class. */
export async function countNotFound(db: InsightsDb, input: { day: string; path: string; referrerHost: string; uaClass: string }): Promise<void> {
  await ensureInsightsTables(db);
  await db.run(sql`
    INSERT INTO mk_not_found (day, path, referrer_host, ua_class, hits) VALUES (${input.day}, ${input.path}, ${input.referrerHost}, ${input.uaClass}, 1)
    ON CONFLICT (day, path, referrer_host, ua_class) DO UPDATE SET hits = hits + 1`);
}
