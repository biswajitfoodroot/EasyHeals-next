"use client";

import { useCallback, useEffect, useState } from "react";

import { buttonClass, cardClass, ghostClass } from "@/components/medical-tourism/admin/shared";
import type { InsightsReport } from "@/lib/insights/report";

const RANGES = [7, 28, 90] as const;
const SOURCE_NAME: Record<string, string> = { ga4: "Google Analytics", search_console: "Search Console" };
const LEVEL_STYLE: Record<string, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warn: "bg-amber-50 text-amber-800 border-amber-200",
  bad: "bg-red-50 text-red-800 border-red-200",
  never: "bg-slate-50 text-slate-700 border-slate-200",
};

const fmt = (n: number) => n.toLocaleString("en-IN");
const pct = (n: number) => `${n.toFixed(1)}%`;
const mins = (seconds: number) => (seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`);

/** Change against the previous period, as text and a colour (green = better). */
function Delta({ now, before, lowerIsBetter = false, suffix = "" }: { now: number; before: number; lowerIsBetter?: boolean; suffix?: string }) {
  if (before === 0 && now === 0) return <span className="text-xs text-slate-400">no data</span>;
  if (before === 0) return <span className="text-xs text-slate-500">new</span>;
  const change = ((now - before) / before) * 100;
  if (Math.abs(change) < 0.5) return <span className="text-xs text-slate-500">no change{suffix}</span>;
  const better = lowerIsBetter ? change < 0 : change > 0;
  return <span className={`text-xs font-medium ${better ? "text-emerald-700" : "text-red-700"}`}>{change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}% vs before</span>;
}

function Kpi({ label, value, now, before, lowerIsBetter }: { label: string; value: string; now: number; before: number; lowerIsBetter?: boolean }) {
  return (
    <div className={cardClass}>
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
      <Delta now={now} before={before} lowerIsBetter={lowerIsBetter} />
    </div>
  );
}

function Table({ title, note, head, rows }: { title: string; note?: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <section className={cardClass}>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No data for this period yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                {head.map((h, i) => <th key={h} className={`py-2 pr-3 font-medium ${i > 0 ? "text-right" : ""}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className="border-b border-slate-100 last:border-0">
                  {row.map((cell, i) => (
                    <td key={i} className={`py-2 pr-3 ${i === 0 ? "max-w-[16rem] break-words text-slate-800" : "whitespace-nowrap text-right text-slate-700"}`}>{typeof cell === "number" ? fmt(cell) : cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** The owner/admin marketing and analytics report. Numbers come from our own stored daily figures. */
export function InsightsAdmin() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(7);
  const [report, setReport] = useState<InsightsReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/admin/insights/report?days=${days}`, { credentials: "include", cache: "no-store" });
      const json = (await response.json().catch(() => null)) as (InsightsReport & { error?: string }) | null;
      if (!response.ok || !json || json.error) throw new Error(json?.error ?? `Request failed (${response.status})`);
      setReport(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the report");
    }
  }, [days]);

  useEffect(() => { void load(); }, [load]);

  async function sync(syncDays: number) {
    setBusy(String(syncDays));
    setMessage("");
    try {
      const response = await fetch("/api/admin/insights/sync", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ days: syncDays }) });
      const json = (await response.json().catch(() => null)) as { results?: { source: string; status: string; rows: number; error?: string }[]; error?: string } | null;
      if (!response.ok || !json?.results) throw new Error(json?.error ?? `Request failed (${response.status})`);
      setMessage(json.results.map((r) => `${SOURCE_NAME[r.source] ?? r.source}: ${r.status}${r.status === "ok" ? ` (${fmt(r.rows)} rows)` : r.error ? ` (${r.error})` : ""}`).join(" · "));
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Sync failed");
    } finally {
      setBusy("");
    }
  }

  const o = report?.overview;
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Marketing insights</h1>
          {report && <p className="text-xs text-slate-500">{report.period.start} to {report.period.end} (India time). The last 2 days are provisional.</p>}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {RANGES.map((range) => (
            <button key={range} type="button" onClick={() => setDays(range)} className={range === days ? buttonClass : ghostClass}>{range} days</button>
          ))}
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!report && !error && <p className="text-sm text-slate-500">Loading…</p>}

      {report && o && (
        <>
          {/* data health first: a number is only as good as its freshness */}
          <section className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Data health</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={ghostClass} disabled={!!busy} onClick={() => sync(3)}>{busy === "3" ? "Pulling…" : "Refresh now"}</button>
                <button type="button" className={ghostClass} disabled={!!busy} onClick={() => sync(90)}>{busy === "90" ? "Pulling… (takes a minute)" : "Load last 90 days"}</button>
              </div>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {report.sync.freshness.map((item) => (
                <li key={item.source} className={`rounded-lg border p-3 text-sm ${LEVEL_STYLE[item.level]}`}>
                  <p className="font-medium">{SOURCE_NAME[item.source] ?? item.source}</p>
                  <p>{item.level === "never" ? "Never pulled yet. Press “Load last 90 days”." : `Last updated ${item.hoursAgo} hours ago`}</p>
                  {item.lastError && <p className="mt-1 break-words text-xs">Last error: {item.lastError}</p>}
                </li>
              ))}
            </ul>
            {message && <p className="mt-2 text-xs text-slate-600">{message}</p>}
            <p className="mt-2 text-xs text-slate-500">Refreshed automatically every morning. Google Analytics counts fewer visitors than really come (ad blockers, declined cookies); use your own enquiry counts for exact numbers.</p>
          </section>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Sessions" value={fmt(o.current.sessions)} now={o.current.sessions} before={o.previous.sessions} />
            <Kpi label="New visitors" value={fmt(o.current.newUsers)} now={o.current.newUsers} before={o.previous.newUsers} />
            <Kpi label="Engaged sessions" value={pct(o.current.engagementRate)} now={o.current.engagementRate} before={o.previous.engagementRate} />
            <Kpi label="Enquiries (key events)" value={fmt(o.current.keyEvents)} now={o.current.keyEvents} before={o.previous.keyEvents} />
            <Kpi label="Avg time per session" value={mins(o.current.avgEngagementSeconds)} now={o.current.avgEngagementSeconds} before={o.previous.avgEngagementSeconds} />
            <Kpi label="Google search clicks" value={fmt(o.current.searchClicks)} now={o.current.searchClicks} before={o.previous.searchClicks} />
            <Kpi label="Search impressions" value={fmt(o.current.searchImpressions)} now={o.current.searchImpressions} before={o.previous.searchImpressions} />
            <Kpi label="Visitors who hit a 404" value={fmt(o.current.notFoundVisits)} now={o.current.notFoundVisits} before={o.previous.notFoundVisits} lowerIsBetter />
          </div>

          <Table
            title="Where visitors come from"
            note="Engaged = stayed 10 seconds or more, viewed 2+ pages, or sent an enquiry."
            head={["Source / medium", "Sessions", "New", "Engaged", "Enquiries"]}
            rows={report.sources.map((r) => [`${r.source} / ${r.medium}`, r.sessions, r.newUsers, pct(r.engagementRate), r.keyEvents])}
          />
          <Table
            title="Campaigns"
            note="Only tagged links (utm_campaign) appear here. Tag every ad link to see which ad works."
            head={["Campaign", "Sessions", "Engaged", "Enquiries"]}
            rows={report.campaigns.map((r) => [`${r.campaign} (${r.source} / ${r.medium})`, r.sessions, pct(r.engagementRate), r.keyEvents])}
          />
          <Table
            title="Pages people land on"
            note="High sessions with low engagement = the first pages to improve."
            head={["Landing page", "Sessions", "Engaged", "Left quickly", "Enquiries"]}
            rows={report.landing.map((r) => [r.page, r.sessions, pct(r.engagementRate), pct(r.bounceRate), r.keyEvents])}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Table title="Devices" head={["Device", "Sessions", "Engaged"]} rows={report.devices.map((r) => [r.device, r.sessions, pct(r.engagementRate)])} />
            <Table title="Countries" head={["Country", "Sessions", "Engaged"]} rows={report.countries.map((r) => [r.country, r.sessions, pct(r.engagementRate)])} />
          </div>
          <Table title="Most viewed pages" head={["Page", "Views", "Seconds per view"]} rows={report.pages.map((r) => [r.page, r.views, r.avgSecondsPerView])} />
          <Table
            title="Google search: what people typed"
            note="Clicks and impressions from Google Search. Position 1 is the top result."
            head={["Search phrase", "Clicks", "Impressions", "Click rate", "Avg position"]}
            rows={report.queries.map((r) => [r.query, r.clicks, r.impressions, pct(r.ctr), r.position])}
          />
          <Table title="Google search: pages shown" head={["Page", "Clicks", "Impressions", "Click rate"]} rows={report.searchPages.map((r) => [r.page, r.clicks, r.impressions, pct(r.ctr)])} />
          <Table
            title="Broken links (404)"
            note="From our own log of visitors who landed on a missing page. Fix or redirect the top ones."
            head={["Address", "Visits", "Real people", "Mostly from"]}
            rows={report.notFound.map((r) => [r.path, r.hits, r.people, r.topReferrer || "direct or unknown"])}
          />
          <Table
            title="Recent pulls"
            head={["Source", "Days covered", "Status", "Rows", "Started"]}
            rows={report.sync.runs.map((r) => [SOURCE_NAME[r.source] ?? r.source, `${r.windowStart} to ${r.windowEnd}`, r.error ? `${r.status}: ${r.error}` : r.status, r.rows, new Date(r.startedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })])}
          />
        </>
      )}
    </div>
  );
}
