"use client";

import { useCallback, useEffect, useState } from "react";

import { buttonClass, cardClass, ghostClass, inputClass, Notice, useAction } from "@/components/medical-tourism/admin/shared";
import type { KeywordRow, KeywordStatus } from "@/lib/seo-keyword-review";

const USED_IN_LABEL: Record<string, string> = { title: "Page title", heading: "Heading", related: "Related searches" };

async function call<T>(method: "GET" | "POST", url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { method, credentials: "include", cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !json) throw new Error(json?.error ?? `Request failed (${response.status})`);
  return json;
}

type Result = { changed: number; skipped: { id: string; reason: string }[] };

/** Owner and admin review suggested phrases: approve, edit or reject, in bulk or one by one, and undo any decision. */
export function SeoKeywordAdmin() {
  const [status, setStatus] = useState<KeywordStatus>("suggested");
  const [rows, setRows] = useState<KeywordRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; phrase: string } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({ q: "", city: "", speciality: "", usedIn: "" });
  const [choices, setChoices] = useState<{ cities: string[]; specialities: string[] }>({ cities: [], specialities: [] });
  const query = new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, v]) => v))).toString();
  const filtered = query !== "";
  const { busy, message, run } = useAction();

  const load = useCallback(async (offset = 0) => {
    try {
      const page = await call<{ data: KeywordRow[]; hasMore: boolean; cities: string[]; specialities: string[] }>("GET", `/api/admin/seo-keywords?status=${status}&offset=${offset}&${query}`);
      setChoices({ cities: page.cities, specialities: page.specialities });
      setRows((current) => (offset ? [...current, ...page.data] : page.data));
      setHasMore(page.hasMore);
      setLoadError("");
      if (!offset) setSelected(new Set());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load");
    }
  }, [status, query]);
  // wait for a pause in typing before searching
  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const ids = [...selected];
  // one decision covers up to 100 phrases
  const selectable = rows.slice(0, 100);
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.id));
  const selectAll = (on: boolean) => setSelected(new Set(on ? selectable.map((r) => r.id) : []));
  const choose = (key: "city" | "speciality" | "usedIn", label: string, options: [string, string][]) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))} className={inputClass}>
      <option value="">{label}: all</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );

  const decide = (action: "approve" | "reject" | "undo", target: string[]) =>
    run(async () => {
      const result = await call<Result>("POST", "/api/admin/seo-keywords", { action, ids: target });
      await load();
      if (result.skipped.length) throw new Error(`${result.changed} done. ${result.skipped.length} not changed: ${result.skipped[0].reason}`);
    }, "Done");

  const collect = () =>
    run(async () => {
      const result = await call<{ added: number }>("POST", "/api/admin/seo-keywords", { action: "collect" });
      await load();
      if (result.added === 0) throw new Error("No new suggestions right now");
    }, "New suggestions added");

  const saveEdit = () =>
    editing &&
    run(async () => {
      const result = await call<Result>("POST", "/api/admin/seo-keywords", { action: "edit", id: editing.id, phrase: editing.phrase });
      if (result.skipped.length) throw new Error(result.skipped[0].reason);
      setEditing(null);
      await load();
    }, "Saved; approve it again to use it");

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6 space-y-4">
      <header>
        <h1 className="text-xl font-bold text-slate-900">SEO keywords</h1>
        <p className="text-sm text-slate-600">Phrases for speciality-by-city pages. Nothing goes live until you approve it, and an approved phrase appears at the next hourly refresh. Any decision can be undone.</p>
      </header>

      <div className={`${cardClass} flex flex-wrap items-center gap-2`}>
        {(["suggested", "approved", "rejected"] as KeywordStatus[]).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={status === s ? buttonClass : ghostClass}>
            {s === "suggested" ? "Suggested" : s === "approved" ? "Approved" : "Rejected"}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" disabled={busy} onClick={collect} className={ghostClass}>Collect new suggestions</button>
      </div>

      <div className={`${cardClass} grid gap-2 sm:grid-cols-2 lg:grid-cols-4`}>
        <input aria-label="Search phrases" placeholder="Search phrase, city or speciality" value={filters.q} onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))} className={inputClass} />
        {choose("speciality", "Speciality", choices.specialities.map((s) => [s, s.replace(/-/g, " ")]))}
        {choose("city", "City", choices.cities.map((c) => [c, c.replace(/-/g, " ")]))}
        {choose("usedIn", "Used in", Object.entries(USED_IN_LABEL))}
      </div>

      <Notice message={message} />
      {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-[44px] items-center gap-2 pe-2 text-sm font-medium">
          <input type="checkbox" checked={allSelected} disabled={selectable.length === 0} onChange={(e) => selectAll(e.target.checked)} className="h-5 w-5" />
          Select all {selectable.length ? `(${selectable.length})` : ""}
        </label>
        {status === "suggested" ? (
          <>
            <button type="button" disabled={busy || ids.length === 0} onClick={() => decide("approve", ids)} className={buttonClass}>Approve selected ({ids.length})</button>
            <button type="button" disabled={busy || ids.length === 0} onClick={() => decide("reject", ids)} className={ghostClass}>Reject selected</button>
          </>
        ) : (
          <button type="button" disabled={busy || ids.length === 0} onClick={() => decide("undo", ids)} className={ghostClass}>Undo selected ({ids.length})</button>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="p-3 w-10"><input type="checkbox" aria-label="Select all shown" checked={allSelected} disabled={selectable.length === 0} onChange={(e) => selectAll(e.target.checked)} className="h-5 w-5" /></th>
              <th className="p-3">Phrase</th><th className="p-3">Page</th><th className="p-3">Used in</th><th className="p-3">Evidence</th><th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">{filtered ? "Nothing matches these filters." : 'Nothing here. Use "Collect new suggestions" to add some.'}</td></tr>}
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top">
                <td className="p-3"><input type="checkbox" aria-label={`Select ${row.phrase}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} className="h-5 w-5" /></td>
                <td className="p-3">
                  {editing?.id === row.id ? (
                    <input className={inputClass} value={editing.phrase} onChange={(e) => setEditing({ id: row.id, phrase: e.target.value })} aria-label="Edit phrase" />
                  ) : row.phrase}
                </td>
                <td className="p-3"><a className="text-teal-700 underline" href={`/specialities/${row.specialitySlug}/${row.citySlug}`} target="_blank" rel="noreferrer">{row.specialitySlug} / {row.citySlug}</a></td>
                <td className="p-3">{USED_IN_LABEL[row.usedIn] ?? row.usedIn}</td>
                <td className="p-3 text-slate-600">{row.evidence}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    {editing?.id === row.id ? (
                      <>
                        <button type="button" disabled={busy} onClick={saveEdit} className={buttonClass}>Save</button>
                        <button type="button" onClick={() => setEditing(null)} className={ghostClass}>Cancel</button>
                      </>
                    ) : status === "suggested" ? (
                      <>
                        <button type="button" disabled={busy} onClick={() => decide("approve", [row.id])} className={buttonClass}>Approve</button>
                        <button type="button" onClick={() => setEditing({ id: row.id, phrase: row.phrase })} className={ghostClass}>Edit</button>
                        <button type="button" disabled={busy} onClick={() => decide("reject", [row.id])} className={ghostClass}>Reject</button>
                      </>
                    ) : (
                      <button type="button" disabled={busy} onClick={() => decide("undo", [row.id])} className={ghostClass}>Undo</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hasMore && <button type="button" onClick={() => load(rows.length)} className={ghostClass}>Load more</button>}
    </main>
  );
}
