/** Network hospital page diagnosis, and the enquiry / lead / appointment counts. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { bounce, buildHospitalReport, diagnose, MIN_SESSIONS } from "@/lib/insights/hospitals";
import { ensureInsightsTables, type InsightsDb } from "@/lib/insights/store";
import { buildSubmissions, periodBounds } from "@/lib/insights/submissions";

const base = { totals: { sessions: 200, bounceRate: 60, keyEvents: 4 }, siteBounceRate: 55, pages: [], devices: [], sources: [], brokenLinks: [] };
const keys = (input: Parameters<typeof diagnose>[0]) => diagnose(input).map((f) => f.key);

describe("diagnose", () => {
  it("refuses to judge a handful of visits", () => {
    expect(keys({ ...base, totals: { sessions: MIN_SESSIONS - 1, bounceRate: 90, keyEvents: 0 } })).toEqual(["thin_data"]);
  });

  it("flags hospital pages that lose more than the site, only past 10 points", () => {
    expect(keys({ ...base, totals: { ...base.totals, bounceRate: 64 } })).not.toContain("worse_than_site");
    const high = diagnose({ ...base, totals: { ...base.totals, bounceRate: 80 } }).find((f) => f.key === "worse_than_site");
    expect(high?.severity).toBe("high");
    expect(high?.detail).toContain("80%");
  });

  it("flags the phone gap only when both devices have enough visits", () => {
    const devices = [{ device: "mobile", sessions: 150, bounceRate: 75 }, { device: "desktop", sessions: 50, bounceRate: 40 }];
    expect(keys({ ...base, devices })).toContain("mobile_gap");
    expect(keys({ ...base, devices: [devices[0], { device: "desktop", sessions: 5, bounceRate: 10 }] })).not.toContain("mobile_gap");
  });

  it("compares the worst ad source with the best search source", () => {
    const sources = [{ source: "facebook", medium: "cpc", sessions: 80, bounceRate: 85 }, { source: "google", medium: "organic", sessions: 90, bounceRate: 50 }];
    expect(keys({ ...base, sources })).toContain("paid_mismatch");
    expect(keys({ ...base, sources: [{ ...sources[0], bounceRate: 55 }, sources[1]] })).not.toContain("paid_mismatch");
  });

  it("names the weakest busy pages, ignoring tiny ones", () => {
    const pages = [
      { page: "/hospitals/a", sessions: 80, bounceRate: 90, keyEvents: 0 },
      { page: "/hospitals/tiny", sessions: 4, bounceRate: 100, keyEvents: 0 },
    ];
    const finding = diagnose({ ...base, pages }).find((f) => f.key === "weak_pages");
    expect(finding?.detail).toContain("/hospitals/a");
    expect(finding?.detail).not.toContain("tiny");
  });

  it("warns about no enquiries, and about broken hospital links", () => {
    const found = keys({ ...base, totals: { sessions: 120, bounceRate: 58, keyEvents: 0 }, brokenLinks: [{ path: "/hospitals/old", people: 9 }] });
    expect(found).toContain("no_enquiries");
    expect(found).toContain("broken_hospital_links");
  });

  it("says so when nothing stands out", () => {
    expect(keys(base)).toEqual(["no_clear_pattern"]);
  });

  it("computes the left-quickly share", () => {
    expect(bounce({ sessions: 200, engaged: 50 })).toBe(75);
    expect(bounce({ sessions: 0, engaged: 0 })).toBe(0);
  });
});

let db: InsightsDb;
beforeEach(() => { db = drizzle(createClient({ url: ":memory:" })) as unknown as InsightsDb; });

describe("buildHospitalReport", () => {
  it("aggregates stored rows and runs the rules", async () => {
    await ensureInsightsTables(db);
    const period = { start: "2026-12-07", end: "2026-12-13" };
    await db.run(sql`INSERT INTO mk_daily_hospital VALUES ('2026-12-10','/hospitals/a','mobile','facebook','cpc',100,20,0), ('2026-12-10','/hospitals/a','desktop','google','organic',50,40,1)`);
    await db.run(sql`INSERT INTO mk_daily_web (day,source,medium,campaign,device,country,language,sessions,engaged_sessions) VALUES ('2026-12-10','google','organic','x','mobile','India','en',300,200)`);
    const report = await buildHospitalReport(db, period);
    expect(report?.totals).toEqual({ sessions: 150, bounceRate: 60, keyEvents: 1 });
    expect(report?.siteBounceRate).toBeCloseTo(33.3, 1);
    expect(report?.devices[0]).toMatchObject({ device: "mobile", bounceRate: 80 });
    expect(report?.findings.map((f) => f.key)).toEqual(expect.arrayContaining(["worse_than_site", "mobile_gap"]));
  });

  it("returns null rather than failing when the tables are missing", async () => {
    expect(await buildHospitalReport(db, { start: "2026-12-07", end: "2026-12-13" })).toBeNull();
  });
});

describe("buildSubmissions", () => {
  it("uses India-time day bounds", () => {
    const { from, to } = periodBounds({ start: "2026-12-13", end: "2026-12-13" });
    expect(new Date(from).toISOString()).toBe("2026-12-12T18:30:00.000Z");
    expect(to - from).toBe(86_400_000);
  });

  it("counts each table by source and tolerates a missing one", async () => {
    await db.run(sql`CREATE TABLE mt_enquiries (id TEXT, utm_source TEXT, utm_campaign TEXT, created_at INTEGER)`);
    await db.run(sql`CREATE TABLE appointments (id TEXT, status TEXT, source_platform TEXT, created_at INTEGER)`);
    const day = Date.parse("2026-12-10T10:00:00+05:30");
    await db.run(sql`INSERT INTO mt_enquiries VALUES ('1','facebook','bn-ad',${day}), ('2','facebook','bn-ad',${day}), ('3',NULL,NULL,${day}), ('4','google',NULL,${Date.parse("2026-11-01T10:00:00+05:30")})`);
    await db.run(sql`INSERT INTO appointments VALUES ('1','requested','web',${day}), ('2','cancelled','web',${day})`);
    const result = await buildSubmissions(db, { start: "2026-12-07", end: "2026-12-13" });
    expect(result.enquiries?.total).toBe(3);
    expect(result.enquiries?.bySource[0]).toEqual({ source: "facebook", count: 2 });
    expect(result.enquiries?.byCampaign).toEqual([{ campaign: "bn-ad", count: 2 }]);
    expect(result.appointments).toMatchObject({ total: 2, byStatus: expect.arrayContaining([{ status: "cancelled", count: 1 }]) });
    expect(result.leads).toBeNull(); // no leads table in this database
  });
});
