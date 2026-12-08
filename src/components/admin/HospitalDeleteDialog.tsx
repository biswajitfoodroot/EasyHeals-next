"use client";

import { useEffect, useMemo, useState } from "react";

import type { LinkAction, LinkGroup } from "@/lib/hospital-delete";

type Props = {
  hospital: { id: string; name: string };
  onClose: () => void;
  /** called once the hospital is gone */
  onDeleted: () => void;
};

type Preview = { name: string; groups: LinkGroup[] };
type Candidate = { id: string; name: string; city: string };

const ACTION_SHORT: Record<LinkAction, string> = { unlink: "Unlink", move: "Move", delete: "Delete" };

const ACTION_STYLE: Record<LinkAction, string> = {
  unlink: "bg-slate-800 text-white border-slate-800",
  move: "bg-teal-600 text-white border-teal-600",
  delete: "bg-red-600 text-white border-red-600",
};

/** What the chosen action will do, in plain words. */
function explain(group: LinkGroup, action: LinkAction, moveTo: Candidate | null): string {
  const what = group.label.toLowerCase();
  if (action === "unlink") return `${group.count} ${what} stay, but are no longer linked to this hospital.`;
  if (action === "move") return `${group.count} ${what} are moved to ${moveTo ? moveTo.name : "the hospital you choose below"}.`;
  return `${group.count} ${what} are permanently deleted with the hospital.`;
}

const outlineButton = "min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50";

/**
 * Delete a hospital. Shows everything linked to it, lets the admin choose what happens to each kind
 * (unlink, move to another hospital, or delete together with it), summarises the result, and then
 * does it all in one step. Every kind needs a choice, because the hospital cannot be removed while
 * any record still points at it.
 */
export function HospitalDeleteDialog({ hospital, onClose, onDeleted }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [choices, setChoices] = useState<Record<string, LinkAction>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [moveTo, setMoveTo] = useState<Candidate | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Candidate[]>([]);
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const recommended = (groups: LinkGroup[]) => Object.fromEntries(groups.map((group) => [group.key, group.defaultAction])) as Record<string, LinkAction>;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/hospitals/${hospital.id}/delete-preview`, { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as (Preview & { error?: string }) | null;
        if (!response.ok || !body) throw new Error(body?.error ?? "Could not load what is linked to this hospital");
        if (cancelled) return;
        setPreview(body);
        setChoices(recommended(body.groups));
      })
      .catch((reason: Error) => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, [hospital.id]);

  // Escape closes the popup (unless it is busy deleting)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  // search for the hospital to move records to
  useEffect(() => {
    if (query.trim().length < 2) { setFound([]); return; }
    const handle = setTimeout(() => {
      fetch(`/api/admin/affiliations?searchHospitals=${encodeURIComponent(query.trim())}`, { credentials: "include", cache: "no-store" })
        .then((response) => (response.ok ? response.json() : { data: [] }))
        .then((body: { data?: Candidate[] }) => setFound((body.data ?? []).filter((item) => item.id !== hospital.id)))
        .catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(handle);
  }, [query, hospital.id]);

  const groups = preview?.groups ?? [];
  const moving = useMemo(() => groups.some((group) => choices[group.key] === "move"), [groups, choices]);
  const totals = useMemo(() => {
    const sum: Record<LinkAction, number> = { unlink: 0, move: 0, delete: 0 };
    for (const group of groups) sum[choices[group.key] ?? group.defaultAction] += group.count;
    return sum;
  }, [groups, choices]);
  const totalRecords = groups.reduce((n, group) => n + group.count, 0);
  const ready = !!preview && understood && !(moving && !moveTo);

  async function confirmDelete() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/hospitals/${hospital.id}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choices, moveTo: moving ? moveTo?.id : null }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Failed to delete hospital");
      onDeleted();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Failed to delete hospital");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="hosp-del-title">
      <div className="w-full sm:max-w-xl max-h-[94vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl">
        {/* header */}
        <div className="flex items-start gap-3 p-5 border-b border-slate-100">
          <span className="shrink-0 h-10 w-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center text-xl" aria-hidden="true">🗑</span>
          <div className="min-w-0">
            <h2 id="hosp-del-title" className="text-lg font-bold text-slate-800">Delete hospital</h2>
            <p className="text-sm text-slate-600 break-words">{hospital.name}</p>
          </div>
        </div>

        {/* body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!preview && !error && <p className="text-sm text-slate-500">Checking what is linked to this hospital…</p>}

          {preview && groups.length === 0 && (
            <p className="text-sm text-slate-700 rounded-xl bg-slate-50 border border-slate-200 p-3">
              Nothing else is linked to this hospital, so it can be deleted cleanly.
            </p>
          )}

          {groups.length > 0 && (
            <>
              <p className="text-sm text-slate-700">
                <strong>{totalRecords} linked record{totalRecords === 1 ? "" : "s"}</strong> in {groups.length} group{groups.length === 1 ? "" : "s"}.
                Choose what happens to each group. Everything is done together when you delete, and nothing changes if any step fails.
              </p>

              <ul className="space-y-3">
                {groups.map((group) => {
                  const action = choices[group.key] ?? group.defaultAction;
                  const more = group.count - group.samples.length;
                  return (
                    <li key={group.key} className="rounded-xl border border-slate-200 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold text-slate-800">{group.label}</p>
                        <span className="shrink-0 text-xs font-bold text-slate-600 bg-slate-100 rounded-full px-2.5 py-1">{group.count}</span>
                      </div>

                      <div className="flex gap-1.5" role="radiogroup" aria-label={`What to do with ${group.label.toLowerCase()}`}>
                        {group.options.map((option) => {
                          const selected = action === option;
                          return (
                            <button
                              key={option}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => setChoices((previous) => ({ ...previous, [group.key]: option }))}
                              className={`flex-1 min-h-[44px] px-3 rounded-lg border text-sm font-semibold transition-colors ${selected ? ACTION_STYLE[option] : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
                            >
                              {selected ? "✓ " : ""}{ACTION_SHORT[option]}
                            </button>
                          );
                        })}
                      </div>

                      <p className={`text-xs ${action === "delete" ? "text-red-700" : "text-slate-600"}`}>{explain(group, action, moveTo)}</p>

                      {group.samples.length > 0 && (
                        <div>
                          <button
                            type="button"
                            className="text-xs font-semibold text-teal-700 underline underline-offset-2 min-h-[32px]"
                            aria-expanded={!!open[group.key]}
                            onClick={() => setOpen((previous) => ({ ...previous, [group.key]: !previous[group.key] }))}
                          >
                            {open[group.key] ? "Hide records" : "Show records"}
                          </button>
                          {open[group.key] && (
                            <ul className="mt-1 text-xs text-slate-600 space-y-0.5 pl-4 list-disc">
                              {group.samples.map((sample, index) => <li key={`${sample}-${index}`} className="break-words">{sample}</li>)}
                              {more > 0 && <li className="list-none -ml-4 text-slate-500">and {more} more</li>}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {moving && (
                <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 space-y-2">
                  <label className="text-sm font-semibold text-slate-800" htmlFor="hosp-move-search">Move records to which hospital?</label>
                  {moveTo ? (
                    <p className="text-sm text-slate-700">
                      <strong>{moveTo.name}</strong>{moveTo.city ? `, ${moveTo.city}` : ""}{" "}
                      <button type="button" className="underline text-teal-700" onClick={() => { setMoveTo(null); setQuery(""); }}>change</button>
                    </p>
                  ) : (
                    <>
                      <input
                        id="hosp-move-search"
                        className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm"
                        placeholder="Type a hospital name or city"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        autoComplete="off"
                      />
                      {found.length > 0 && (
                        <ul className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg bg-white divide-y divide-slate-100">
                          {found.map((item) => (
                            <li key={item.id}>
                              <button type="button" className="w-full text-left px-3 py-2 min-h-[44px] text-sm hover:bg-slate-50" onClick={() => setMoveTo(item)}>
                                {item.name}{item.city ? <span className="text-slate-500">, {item.city}</span> : null}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs text-slate-600">Choose a hospital to continue.</p>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {error && <p role="alert" className="text-sm rounded-lg px-3 py-2 bg-red-50 text-red-700">{error}</p>}
        </div>

        {/* footer */}
        <div className="border-t border-slate-100 p-5 space-y-3 bg-white rounded-b-2xl">
          {groups.length > 0 && (
            <p className="text-xs text-slate-600" aria-live="polite">
              {[
                totals.delete ? `${totals.delete} deleted` : null,
                totals.unlink ? `${totals.unlink} unlinked` : null,
                totals.move ? `${totals.move} moved` : null,
              ].filter(Boolean).join(" · ")}
              {preview && (
                <button type="button" className="ml-3 underline text-teal-700" onClick={() => setChoices(recommended(groups))}>Reset to recommended</button>
              )}
            </p>
          )}
          <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer min-h-[44px]">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
            <span>I understand that deleting this hospital cannot be undone.</span>
          </label>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button type="button" className={outlineButton} onClick={onClose} disabled={busy}>Cancel</button>
            <button
              type="button"
              className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-40"
              onClick={confirmDelete}
              disabled={busy || !ready}
            >
              {busy ? "Deleting…" : groups.length ? "Apply choices and delete hospital" : "Delete hospital"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
