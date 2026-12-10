"use client";

import { useEffect, useState } from "react";

import { buttonClass, cardClass, ghostClass, inputClass } from "@/components/medical-tourism/admin/shared";
import type { OnboardingRow } from "@/lib/onboarding/data";
import { AGREEMENT_LABEL, STAGES, STAGE_LABEL, type AgreementState } from "@/lib/onboarding/rules";
import { BASE, call, day } from "./api";

type ListReply = {
  data: OnboardingRow[];
  hasMore: boolean;
  total: number;
  cities: string[];
  origins: string[];
  advisors: { id: string; name: string }[];
  me: { seesAll: boolean; role: string };
};

const EMPTY = { q: "", city: "", origin: "", stage: "", agreement: "", advisor: "", followUp: "", notInCrm: "", askedFor: "", requestedDays: "", sort: "", awaitingApproval: "" };

/** The list with its columns and filters; "mine" is the advisor's queue, most urgent first. */
export function HospitalList({ view, version, onOpen }: { view: "list" | "mine"; version: number; onOpen: (id: string) => void }) {
  const [filters, setFilters] = useState(EMPTY);
  const [reply, setReply] = useState<ListReply | null>(null);
  const [rows, setRows] = useState<OnboardingRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [changed, setChanged] = useState(0);
  const [sendResult, setSendResult] = useState("");

  const query = new URLSearchParams({ view, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }).toString();

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      call<ListReply>(`?${query}`)
        .then((r) => { if (!cancelled) { setReply(r); setRows(r.data); setPicked([]); setError(""); } })
        .catch((e: Error) => { if (!cancelled) setError(e.message); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, version, changed]);

  async function loadMore() {
    setBusy(true);
    try {
      const next = await call<ListReply>(`?${query}&offset=${rows.length}`);
      setRows((held) => [...held, ...next.data]);
      setReply(next);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }

  async function bulk(body: { advisorUserId?: string | null; stage?: string }) {
    setBusy(true);
    try {
      await call("", "POST", { hospitalIds: picked.slice(0, 100), ...body });
      setChanged((v) => v + 1);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }

  /** One at a time, so one that needs a person does not stop the rest. */
  async function sendToCrm() {
    const chosen = rows.filter((r) => picked.includes(r.id));
    if (!window.confirm(`Send ${chosen.length} hospital(s) to the CRM?\n\nOnes not in the CRM are added. Existing CRM records are not changed.`)) return;
    setBusy(true); setSendResult("");
    let sent = 0;
    const problems: string[] = [];
    for (const [i, row] of chosen.entries()) {
      setSendResult(`Sending ${i + 1} of ${chosen.length}…`);
      try {
        await call("/crm", "POST", { action: "send", hospitalId: row.id });
        sent++;
      } catch (e) { problems.push(`${row.name}: ${(e as Error).message}`); }
    }
    setSendResult([`${sent} of ${chosen.length} sent to the CRM.`, ...problems].join("\n"));
    setChanged((v) => v + 1);
    setBusy(false);
  }

  const set = (key: keyof typeof EMPTY, value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const select = (key: keyof typeof EMPTY, label: string, options: [string, string][]) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => set(key, e.target.value)} className={inputClass}>
      <option value="">{label}: all</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );
  const toggle = (key: "followUp" | "notInCrm" | "askedFor" | "awaitingApproval", label: string) => (
    <label className="flex min-h-[44px] items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={filters[key] === "1"} onChange={(e) => set(key, e.target.checked ? "1" : "")} /> {label}
    </label>
  );
  const canBulk = view === "list" && reply?.me.seesAll;

  return (
    <section className="space-y-3">
      <div className={`${cardClass} space-y-2`}>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <input aria-label="Search by name or city" placeholder="Search name or city" value={filters.q} onChange={(e) => set("q", e.target.value)} className={inputClass} />
          {select("city", "City", (reply?.cities ?? []).map((c) => [c, c]))}
          {select("origin", "Origin", (reply?.origins ?? []).map((o) => [o, o]))}
          {select("stage", "Stage", STAGES.map((s) => [s, STAGE_LABEL[s]]))}
          {select("agreement", "Agreement", (Object.keys(AGREEMENT_LABEL) as AgreementState[]).map((a) => [a, AGREEMENT_LABEL[a]]))}
          {view === "list" && select("advisor", "Advisor", [["none", "Not assigned"], ...(reply?.advisors ?? []).map((a): [string, string] => [a.id, a.name])])}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {toggle("awaitingApproval", "Waiting for approval")}
          {toggle("followUp", "Needs follow-up")}
          {toggle("notInCrm", "Not in the CRM")}
          {toggle("askedFor", "Asked for by patients")}
          <div className="w-full sm:w-52">{select("requestedDays", "Last request", [["1", "Past 24 hours"], ["7", "Past 7 days"], ["30", "Past 30 days"], ["90", "Past 90 days"]])}</div>
          {view === "list" && (
            <select aria-label="Sort by" value={filters.sort} onChange={(e) => set("sort", e.target.value)} className={`${inputClass} sm:w-56`}>
              <option value="">Sort: most requests</option>
              <option value="latest">Sort: newest request</option>
              <option value="oldest">Sort: oldest request</option>
              <option value="name">Sort: hospital name</option>
            </select>
          )}
          <span className="flex-1" />
          <span className="text-sm text-slate-500">{reply ? `${reply.total} hospitals` : ""}</span>
          <a href={`${BASE}?${query}&format=csv`} className={`${ghostClass} inline-flex items-center`}>Export CSV</a>
        </div>
        {canBulk && picked.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
            <span className="text-sm font-semibold">{picked.length} selected</span>
            <select aria-label="Assign advisor" disabled={busy} value="" onChange={(e) => e.target.value && void bulk({ advisorUserId: e.target.value === "none" ? null : e.target.value })} className={`${inputClass} sm:w-56`}>
              <option value="">Assign advisor…</option>
              <option value="none">Remove advisor</option>
              {reply!.advisors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select aria-label="Set stage" disabled={busy} value="" onChange={(e) => e.target.value && void bulk({ stage: e.target.value })} className={`${inputClass} sm:w-48`}>
              <option value="">Set stage…</option>
              {(["listed", "contacted", "in_discussion"] as const).map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </select>
            {(reply!.me.role === "owner" || reply!.me.role === "admin") && (
              <button type="button" disabled={busy} onClick={() => void sendToCrm()} className={buttonClass}>Send to CRM</button>
            )}
          </div>
        )}
      </div>

      {sendResult && <p role="status" className="whitespace-pre-line rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{sendResult}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!reply && !error && <p className="text-sm text-slate-500">Loading…</p>}

      {reply && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                {canBulk && <th className="p-3"><input type="checkbox" aria-label="Select all shown" checked={rows.length > 0 && picked.length === Math.min(rows.length, 100)} onChange={(e) => setPicked(e.target.checked ? rows.slice(0, 100).map((r) => r.id) : [])} /></th>}
                <th className="p-3">Hospital</th><th className="p-3">Origin</th><th className="p-3">Stage</th><th className="p-3">Agreement</th><th className="p-3">Advisor</th><th className="p-3">Last contact</th><th className="p-3">Next follow-up</th><th className="p-3">CRM</th><th className="p-3">Requests (90 days)</th><th className="p-3">Last request</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={11} className="p-6 text-center text-slate-500">{view === "mine" ? "No hospitals are waiting for you." : "No hospitals match these filters."}</td></tr>}
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  {canBulk && <td className="p-3"><input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.id] : p.filter((id) => id !== r.id)))} /></td>}
                  <td className="p-3">
                    <button type="button" onClick={() => onOpen(r.id)} className="min-h-[44px] text-left font-semibold text-teal-700 hover:underline">{r.name}</button>
                    <div className="text-xs text-slate-500">{r.city}</div>
                    {r.awaitingApproval && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Waiting for approval</span>}
                  </td>
                  <td className="p-3">{r.origin}</td>
                  <td className="p-3">{STAGE_LABEL[r.stage]}</td>
                  <td className="p-3">
                    {AGREEMENT_LABEL[r.agreement]}{r.tier ? ` · ${r.tier}` : ""}
                    {r.agreement === "signed" && !(r.domestic && r.international) && <div className="text-xs text-slate-500">{r.domestic ? "India only" : r.international ? "International only" : "No scope"}</div>}
                  </td>
                  <td className="p-3">{r.advisorName ?? "—"}</td>
                  <td className="p-3">{day(r.lastContactAt)}</td>
                  <td className={`p-3 ${r.overdue ? "font-semibold text-red-700" : ""}`}>{day(r.nextFollowUpAt)}{r.overdue ? " (overdue)" : ""}</td>
                  <td className="p-3">{r.inCrm ? "Linked" : "No"}</td>
                  <td className="p-3">{r.requests}</td>
                  <td className="p-3">{day(r.lastRequestAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reply?.hasMore && <button type="button" disabled={busy} onClick={() => void loadMore()} className={buttonClass}>Load More</button>}
    </section>
  );
}
