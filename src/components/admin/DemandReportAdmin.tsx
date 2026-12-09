"use client";

import { useEffect, useState } from "react";

import { cardClass, ghostClass } from "@/components/medical-tourism/admin/shared";
import type { DemandRow, DemandStatus } from "@/lib/demand-report";

const STATUS_LABEL: Record<DemandStatus, { text: string; hint: string }> = {
  gap: { text: "Gap", hint: "People search; no providers listed, so no page" },
  "no-network": { text: "No network provider", hint: "A page exists but no network provider; a partnership would meet demand" },
  "no-page": { text: "Needs a page", hint: "Searches we cannot match to a speciality page yet" },
  covered: { text: "Covered", hint: "A page with network providers" },
};

/** The monthly demand report: where new pages or new network partners would meet the most searches. */
export function DemandReportAdmin() {
  const [rows, setRows] = useState<DemandRow[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<DemandStatus | "all">("all");

  useEffect(() => {
    fetch("/api/admin/demand", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const json = (await response.json().catch(() => null)) as { data?: DemandRow[]; error?: string } | null;
        if (!response.ok || !json?.data) throw new Error(json?.error ?? `Request failed (${response.status})`);
        setRows(json.data);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const shown = (rows ?? []).filter((row) => filter === "all" || row.status === filter);

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6 space-y-4">
      <header>
        <h1 className="text-xl font-bold text-slate-900">Demand report</h1>
        <p className="text-sm text-slate-600">Searches in the last 30 days by speciality and city, against EasyHeals pages and network providers. Counts only; no patient text is stored here.</p>
      </header>

      <div className={`${cardClass} flex flex-wrap items-center gap-2`}>
        {(["all", "gap", "no-network", "no-page", "covered"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={filter === s ? "min-h-[44px] px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold" : ghostClass}>
            {s === "all" ? "All" : STATUS_LABEL[s].text}
          </button>
        ))}
        <span className="flex-1" />
        <a href="/api/admin/demand?format=csv" className={ghostClass + " inline-flex items-center"}>Download CSV</a>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {rows === null && !error && <p className="text-sm text-slate-500">Loading…</p>}

      {rows && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr><th className="p-3">Speciality</th><th className="p-3">City</th><th className="p-3">Searches</th><th className="p-3">Change</th><th className="p-3">Network providers</th><th className="p-3">Status</th></tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No searches in this view yet.</td></tr>}
              {shown.map((row) => (
                <tr key={`${row.speciality}-${row.city}`} className="border-t border-slate-100">
                  <td className="p-3">{row.speciality}</td>
                  <td className="p-3">{row.city}</td>
                  <td className="p-3">{row.searches}</td>
                  <td className="p-3">{row.change > 0 ? `+${row.change}` : row.change}</td>
                  <td className="p-3">{row.networkProviders}</td>
                  <td className="p-3" title={STATUS_LABEL[row.status].hint}>{STATUS_LABEL[row.status].text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
