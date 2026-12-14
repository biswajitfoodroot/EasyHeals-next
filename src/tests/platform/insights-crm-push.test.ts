/** The daily copy sent to the CRM: what is sent, where, and that failures never leak details. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pushKeyMatches, pushReportsToCrm, REPORT_DAYS } from "@/lib/insights/crm-push";
import type { InsightsDb } from "@/lib/insights/store";

const NOW = new Date("2026-12-13T08:00:00Z");
let db: InsightsDb;

beforeEach(() => {
  db = drizzle(createClient({ url: ":memory:" })) as unknown as InsightsDb;
  vi.stubEnv("MT_CRM_URL", "https://crm.example.test/");
  vi.stubEnv("MARKETING_PUSH_KEY", "push-key-VALUE");
});
afterEach(() => vi.unstubAllEnvs());

describe("pushReportsToCrm", () => {
  it("sends the 7, 28 and 90 day reports with the key", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    const result = await pushReportsToCrm(db, { now: NOW, fetchImpl });
    expect(result).toEqual({ status: "ok", sent: 3 });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://crm.example.test/v1/internal/marketing/snapshots");
    expect((init.headers as Record<string, string>)["x-internal-key"]).toBe("push-key-VALUE");
    const body = JSON.parse(String(init.body)) as { reports: { days: number; generatedAt: string; overview: unknown }[] };
    expect(body.reports.map((r) => r.days)).toEqual([...REPORT_DAYS]);
    expect(body.reports[0].generatedAt).toBe(NOW.toISOString());
  });

  it("is skipped, not failed, when the CRM settings are missing", async () => {
    vi.stubEnv("MARKETING_PUSH_KEY", "");
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    expect((await pushReportsToCrm(db, { now: NOW, fetchImpl })).status).toBe("skipped");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports the CRM's status code only when it refuses", async () => {
    const fetchImpl = vi.fn(async () => new Response("secret patient detail", { status: 401 })) as unknown as typeof fetch;
    expect(await pushReportsToCrm(db, { now: NOW, fetchImpl })).toEqual({ status: "failed", error: "CRM answered 401" });
  });

  it("never echoes a network error message", async () => {
    const fetchImpl = vi.fn(async () => { throw new Error("connect ECONNREFUSED https://crm.example.test"); }) as unknown as typeof fetch;
    const result = await pushReportsToCrm(db, { now: NOW, fetchImpl });
    expect(result).toEqual({ status: "failed", error: "CRM could not be reached" });
  });
});

describe("pushKeyMatches", () => {
  it("accepts only the exact key and never a missing one", () => {
    expect(pushKeyMatches("abc", "abc")).toBe(true);
    expect(pushKeyMatches("abd", "abc")).toBe(false);
    expect(pushKeyMatches("abc", undefined)).toBe(false);
    expect(pushKeyMatches(null, "abc")).toBe(false);
    expect(pushKeyMatches("", "")).toBe(false);
  });
});
