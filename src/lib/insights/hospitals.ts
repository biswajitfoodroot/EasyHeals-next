/**
 * Network hospital pages (/hospitals and /hospital/...): who lands there, who leaves, and the most likely reasons.
 *
 * Google cannot say WHY someone left. What the data can show is where the leaving is concentrated:
 * which device, which traffic source, which page. Each finding below is a plain rule over those
 * numbers, says what it saw, and says what to check next. It never claims a cause it cannot see.
 * Counts only; no personal data.
 */
import { sql } from "drizzle-orm";

import type { Period } from "./report";
import type { InsightsDb } from "./store";

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const str = (v: unknown) => String(v ?? "");
const round1 = (n: number) => Math.round(n * 10) / 10;

/** fewer sessions than this is noise, not a pattern */
export const MIN_SESSIONS = 30;

export type Slice = { sessions: number; engaged: number; keyEvents: number };
export type Finding = { key: string; severity: "high" | "medium" | "info"; title: string; detail: string; check: string };

export type HospitalReport = {
  totals: { sessions: number; bounceRate: number; keyEvents: number };
  siteBounceRate: number;
  pages: { page: string; sessions: number; bounceRate: number; keyEvents: number }[];
  devices: { device: string; sessions: number; bounceRate: number }[];
  sources: { source: string; medium: string; sessions: number; bounceRate: number }[];
  brokenLinks: { path: string; people: number }[];
  findings: Finding[];
};

/** "Left quickly" share: sessions that were not engaged. */
export const bounce = (s: { sessions: number; engaged: number }) => (s.sessions > 0 ? round1(100 - (s.engaged / s.sessions) * 100) : 0);

const PAID = /cpc|paid|ppc|cpm|display|banner/i;
const isPaid = (source: string, medium: string) => PAID.test(medium) || (/fb|facebook|instagram|meta/i.test(source) && /ad|paid|cpc|social/i.test(medium));

/** The rules. Pure, so each can be tested with plain numbers. */
export function diagnose(input: Pick<HospitalReport, "totals" | "siteBounceRate" | "pages" | "devices" | "sources" | "brokenLinks">): Finding[] {
  const findings: Finding[] = [];
  const { totals, siteBounceRate, pages, devices, sources, brokenLinks } = input;

  if (totals.sessions < MIN_SESSIONS) {
    return [{ key: "thin_data", severity: "info", title: "Too few visits to judge", detail: `Only ${totals.sessions} visits landed on hospital pages in this period (at least ${MIN_SESSIONS} are needed to see a pattern).`, check: "Look at the 28 or 90 day view, or wait for more traffic." }];
  }

  const gap = round1(totals.bounceRate - siteBounceRate);
  if (gap >= 10) {
    findings.push({ key: "worse_than_site", severity: gap >= 20 ? "high" : "medium", title: "Hospital pages lose more visitors than the rest of the site", detail: `${totals.bounceRate}% leave quickly on hospital pages, against ${siteBounceRate}% across the whole site (${gap} points worse).`, check: "Compare a hospital page with a treatment page: what does the treatment page offer that the hospital page does not (price range, doctors, a clear next step)?" });
  }

  const mobile = devices.find((d) => d.device === "mobile");
  const desktop = devices.find((d) => d.device === "desktop");
  if (mobile && desktop && mobile.sessions >= MIN_SESSIONS && desktop.sessions >= MIN_SESSIONS && mobile.bounceRate - desktop.bounceRate >= 10) {
    const share = Math.round((mobile.sessions / totals.sessions) * 100);
    findings.push({ key: "mobile_gap", severity: mobile.bounceRate - desktop.bounceRate >= 20 ? "high" : "medium", title: "Phone visitors leave much more than computer visitors", detail: `Phones: ${mobile.bounceRate}% leave quickly. Computers: ${desktop.bounceRate}%. Phones are ${share}% of hospital page visits.`, check: "Open the top hospital pages on a phone on mobile data: how long until it loads, are images heavy, is the call or enquire button visible without scrolling?" });
  }

  const eligible = sources.filter((s) => s.sessions >= MIN_SESSIONS);
  const paid = eligible.filter((s) => isPaid(s.source, s.medium));
  const organic = eligible.filter((s) => /organic/i.test(s.medium));
  if (paid.length && organic.length) {
    const worstPaid = [...paid].sort((a, b) => b.bounceRate - a.bounceRate)[0];
    const bestOrganic = [...organic].sort((a, b) => a.bounceRate - b.bounceRate)[0];
    if (worstPaid.bounceRate - bestOrganic.bounceRate >= 15) {
      findings.push({ key: "paid_mismatch", severity: "medium", title: "Visitors from ads leave more than visitors from search", detail: `${worstPaid.source} / ${worstPaid.medium}: ${worstPaid.bounceRate}% leave quickly. ${bestOrganic.source} / ${bestOrganic.medium}: ${bestOrganic.bounceRate}%.`, check: "Does the ad promise something (a price, a treatment, a language) the hospital page does not show at once? Send the ad to a page that matches it." });
    }
  }

  const weak = pages.filter((p) => p.sessions >= MIN_SESSIONS && p.bounceRate - totals.bounceRate >= 15).sort((a, b) => b.sessions - a.sessions).slice(0, 3);
  if (weak.length) {
    findings.push({ key: "weak_pages", severity: "medium", title: "A few hospital pages lose far more visitors than the others", detail: weak.map((p) => `${p.page}: ${p.bounceRate}% leave quickly (${p.sessions} visits)`).join("; "), check: "Compare these pages with the best hospital page: missing photos, missing doctors or treatments, no price, or an old or thin description." });
  }

  if (totals.sessions >= 50 && totals.keyEvents === 0) {
    findings.push({ key: "no_enquiries", severity: "high", title: "Nobody sent an enquiry from hospital pages", detail: `${totals.sessions} visits and no enquiry events recorded.`, check: "First confirm the enquiry event is marked as a key event in Google Analytics, so this is not just a tracking gap. Then check whether each hospital page has a clear enquiry or appointment button." });
  }

  const broken = brokenLinks.filter((b) => b.people >= 3).slice(0, 3);
  if (broken.length) {
    findings.push({ key: "broken_hospital_links", severity: "high", title: "People reach missing hospital pages", detail: broken.map((b) => `${b.path} (${b.people} people)`).join("; "), check: "Redirect these old addresses to the matching hospital page or to the hospital list." });
  }

  if (!findings.length) {
    findings.push({ key: "no_clear_pattern", severity: "info", title: "No clear pattern in where visitors leave", detail: "Device, traffic source and page results are all close to the site average.", check: "The reason may be on the page itself. Review the top pages with real patients in mind, or ask the coordinators what visitors say they were looking for." });
  }
  return findings;
}

async function rows(db: InsightsDb, query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await db.all(query)) as Row[];
}

export async function buildHospitalReport(db: InsightsDb, period: Period): Promise<HospitalReport | null> {
  try {
    const between = sql`day >= ${period.start} AND day <= ${period.end}`;
    const total = (await rows(db, sql`SELECT SUM(sessions) AS s, SUM(engaged_sessions) AS e, SUM(key_events) AS k FROM mk_daily_hospital WHERE ${between}`))[0] ?? {};
    const site = (await rows(db, sql`SELECT SUM(sessions) AS s, SUM(engaged_sessions) AS e FROM mk_daily_web WHERE ${between}`))[0] ?? {};
    const sessions = num(total.s);
    const slice = (r: Row) => ({ sessions: num(r.s), engaged: num(r.e), keyEvents: num(r.k) });

    const pages = (await rows(db, sql`SELECT landing_page AS p, SUM(sessions) AS s, SUM(engaged_sessions) AS e, SUM(key_events) AS k FROM mk_daily_hospital WHERE ${between} GROUP BY landing_page ORDER BY s DESC LIMIT 15`))
      .map((r) => ({ page: str(r.p), sessions: slice(r).sessions, bounceRate: bounce(slice(r)), keyEvents: slice(r).keyEvents }));
    const devices = (await rows(db, sql`SELECT device AS d, SUM(sessions) AS s, SUM(engaged_sessions) AS e FROM mk_daily_hospital WHERE ${between} GROUP BY device ORDER BY s DESC LIMIT 6`))
      .map((r) => ({ device: str(r.d), sessions: slice(r).sessions, bounceRate: bounce(slice(r)) }));
    const sources = (await rows(db, sql`SELECT source AS a, medium AS m, SUM(sessions) AS s, SUM(engaged_sessions) AS e FROM mk_daily_hospital WHERE ${between} GROUP BY source, medium ORDER BY s DESC LIMIT 10`))
      .map((r) => ({ source: str(r.a), medium: str(r.m), sessions: slice(r).sessions, bounceRate: bounce(slice(r)) }));
    const brokenLinks = (await rows(db, sql`SELECT path AS p, SUM(CASE WHEN ua_class = 'browser' THEN hits ELSE 0 END) AS people FROM mk_not_found WHERE ${between} AND path LIKE '/hospital%' GROUP BY path ORDER BY people DESC LIMIT 10`).catch(() => []))
      .map((r) => ({ path: str(r.p), people: num(r.people) }));

    const report = {
      totals: { sessions, bounceRate: bounce({ sessions, engaged: num(total.e) }), keyEvents: num(total.k) },
      siteBounceRate: bounce({ sessions: num(site.s), engaged: num(site.e) }),
      pages, devices, sources, brokenLinks,
    };
    return { ...report, findings: diagnose(report) };
  } catch {
    return null;
  }
}
