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
  const { busy, message, run } = useAction();

  const load = useCallback(async (offset = 0) => {
    try {
      const page = await call<{ data: KeywordRow[]; hasMore: boolean }>("GET", `/api/admin/seo-keywords?status=${status}&offset=${offset}`);
      setRows((current) => (offset ? [...current, ...page.data] : page.data));
      setHasMore(page.hasMore);
      setLoadError("");
      if (!offset) setSelected(new Set());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load");
    }
  }, [status]);
  useEffect(() => { void load(); }, [load]);

  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const ids = [...selected];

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

      <Notice message={message} />
      {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}

      {status === "suggested" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || ids.length === 0} onClick={() => decide("approve", ids)} className={buttonClass}>Approve selected ({ids.length})</button>
          <button type="button" disabled={busy || ids.length === 0} onClick={() => decide("reject", ids)} className={ghostClass}>Reject selected</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              {status === "suggested" && <th className="p-3 w-10"><span className="sr-only">Select</span></th>}
              <th className="p-3">Phrase</th><th className="p-3">Page</th><th className="p-3">Used in</th><th className="p-3">Evidence</th><th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">Nothing here. Use "Collect new suggestions" to add some.</td></tr>}
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 align-top">
                {status === "suggested" && <td className="p-3"><input type="checkbox" aria-label={`Select ${row.phrase}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} className="h-5 w-5" /></td>}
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
