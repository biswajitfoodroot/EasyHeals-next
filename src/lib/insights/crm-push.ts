/**
 * Sends a finished copy of the marketing report to the CRM, where owners and admins read it.
 *
 * The CRM never calls Google. It stores what we send (7, 28 and 90 day views) and shows it.
 * Reuses the address the medical tourism leads already go to (MT_CRM_URL); the shared secret is
 * MARKETING_PUSH_KEY, set to the same value on the CRM.
 *
 * Errors hold a status code only. The report holds no personal data, but CRM replies might.
 */
import { createHash, timingSafeEqual } from "node:crypto";

import { buildReport, reportPeriods } from "./report";
import type { InsightsDb } from "./store";
import { buildHospitalReport } from "./hospitals";
import { buildSubmissions } from "./submissions";
import { runInsightsSync, type SyncResult } from "./sync";

type FetchFn = typeof fetch;

export const REPORT_DAYS = [7, 28, 90] as const;
const TIMEOUT_MS = 30_000;

export type PushResult = { status: "ok" | "failed" | "skipped"; sent?: number; error?: string };

export function crmPushSettings(): { url: string; key: string } | null {
  const url = (process.env.MT_CRM_URL ?? "").trim().replace(/\/+$/, "");
  const key = process.env.MARKETING_PUSH_KEY ?? "";
  return url && key ? { url, key } : null;
}

export async function pushReportsToCrm(db: InsightsDb, options: { now?: Date; fetchImpl?: FetchFn } = {}): Promise<PushResult> {
  const settings = crmPushSettings();
  if (!settings) return { status: "skipped", error: "MT_CRM_URL or MARKETING_PUSH_KEY is not set" };
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const reports = [];
    for (const days of REPORT_DAYS) {
      const now = options.now ?? new Date();
      const { current, previous } = reportPeriods(days, now);
      const report = await buildReport(db, { days, now });
      // our own enquiry, lead and appointment counts, beside Google's traffic figures
      reports.push({ ...report, submissions: { current: await buildSubmissions(db, current), previous: await buildSubmissions(db, previous) }, hospitals: await buildHospitalReport(db, current) });
    }
    const response = await fetchImpl(`${settings.url}/v1/internal/marketing/snapshots`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-key": settings.key },
      body: JSON.stringify({ reports }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { status: "failed", error: `CRM answered ${response.status}` };
    return { status: "ok", sent: reports.length };
  } catch (error) {
    // never echo the message: it can carry the address
    return { status: "failed", error: error instanceof Error && error.name === "TimeoutError" ? "CRM timed out" : "CRM could not be reached" };
  }
}

/** The daily job: pull from Google, then send the CRM a fresh copy. A failed pull still sends what is held, so the CRM shows its true age. */
export async function syncAndPush(db: InsightsDb, options: { days: number; now?: Date; fetchImpl?: FetchFn }): Promise<{ results: SyncResult[]; crm: PushResult }> {
  const results = await runInsightsSync(db, { days: options.days, now: options.now, fetchImpl: options.fetchImpl });
  const crm = await pushReportsToCrm(db, { now: options.now, fetchImpl: options.fetchImpl });
  return { results, crm };
}

/** Compares hashes so the length of the real key never shows in the timing. A missing key never matches. */
export function pushKeyMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  return timingSafeEqual(createHash("sha256").update(given).digest(), createHash("sha256").update(expected).digest());
}
