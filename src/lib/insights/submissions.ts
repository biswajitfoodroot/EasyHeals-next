/**
 * How many people actually asked for help in a period, from our own records (not Google's):
 * medical tourism enquiries, website leads and appointment bookings.
 *
 * Counts only, with the traffic source they came from. No names, phones or notes.
 * A table that does not exist (a fresh database) gives null for that part instead of failing the report.
 */
import { sql } from "drizzle-orm";

import type { Period } from "./report";
import type { InsightsDb } from "./store";

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const str = (v: unknown) => String(v ?? "");

export type Counted = { total: number; bySource: { source: string; count: number }[] };
export type Submissions = {
  period: Period;
  enquiries: (Counted & { byCampaign: { campaign: string; count: number }[] }) | null;
  leads: Counted | null;
  appointments: (Counted & { byStatus: { status: string; count: number }[] }) | null;
};

/** India-time day window as epoch milliseconds, end exclusive. */
export function periodBounds(period: Period): { from: number; to: number } {
  const from = Date.parse(`${period.start}T00:00:00+05:30`);
  return { from, to: Date.parse(`${period.end}T00:00:00+05:30`) + 86_400_000 };
}

async function safe<T>(job: () => Promise<T>): Promise<T | null> {
  try {
    return await job();
  } catch {
    return null;
  }
}

async function grouped(db: InsightsDb, query: ReturnType<typeof sql>): Promise<{ key: string; count: number }[]> {
  return ((await db.all(query)) as Row[]).map((r) => ({ key: str(r.k), count: num(r.c) }));
}

export async function buildSubmissions(db: InsightsDb, period: Period): Promise<Submissions> {
  const { from, to } = periodBounds(period);
  const inRange = sql`created_at >= ${from} AND created_at < ${to}`;

  const enquiries = await safe(async () => {
    const bySource = await grouped(db, sql`SELECT COALESCE(NULLIF(utm_source, ''), 'direct / unknown') AS k, COUNT(*) AS c FROM mt_enquiries WHERE ${inRange} GROUP BY k ORDER BY c DESC LIMIT 10`);
    const byCampaign = await grouped(db, sql`SELECT utm_campaign AS k, COUNT(*) AS c FROM mt_enquiries WHERE ${inRange} AND utm_campaign IS NOT NULL AND utm_campaign <> '' GROUP BY k ORDER BY c DESC LIMIT 10`);
    return { total: bySource.reduce((n, r) => n + r.count, 0), bySource: bySource.map((r) => ({ source: r.key, count: r.count })), byCampaign: byCampaign.map((r) => ({ campaign: r.key, count: r.count })) };
  });

  const leads = await safe(async () => {
    const bySource = await grouped(db, sql`SELECT COALESCE(NULLIF(source, ''), 'unknown') AS k, COUNT(*) AS c FROM leads WHERE ${inRange} GROUP BY k ORDER BY c DESC LIMIT 10`);
    return { total: bySource.reduce((n, r) => n + r.count, 0), bySource: bySource.map((r) => ({ source: r.key, count: r.count })) };
  });

  const appointments = await safe(async () => {
    const bySource = await grouped(db, sql`SELECT COALESCE(NULLIF(source_platform, ''), 'web') AS k, COUNT(*) AS c FROM appointments WHERE ${inRange} GROUP BY k ORDER BY c DESC LIMIT 10`);
    const byStatus = await grouped(db, sql`SELECT status AS k, COUNT(*) AS c FROM appointments WHERE ${inRange} GROUP BY k ORDER BY c DESC LIMIT 10`);
    return { total: bySource.reduce((n, r) => n + r.count, 0), bySource: bySource.map((r) => ({ source: r.key, count: r.count })), byStatus: byStatus.map((r) => ({ status: r.key, count: r.count })) };
  });

  return { period, enquiries, leads, appointments };
}
