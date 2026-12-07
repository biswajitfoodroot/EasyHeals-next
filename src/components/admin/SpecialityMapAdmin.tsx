"use client";

import { useEffect, useMemo, useState } from "react";

import { buttonClass, cardClass, ghostClass, inputClass, Notice, useAction } from "@/components/medical-tourism/admin/shared";
import type { SpecialityMap, SpecialityMapItem } from "@/lib/speciality-map";

type View = "todo" | "approved" | "all";

const TYPE_LABEL: Record<string, string> = { treatment: "Treatment", procedure: "Procedure", pathology: "Lab test", radiology: "Imaging", service: "Service" };

async function request<T>(method: "GET" | "PUT", body?: unknown): Promise<T> {
  const response = await fetch("/api/admin/specialities", {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !json) throw new Error(json?.error ?? `Request failed (${response.status})`);
  return json;
}

/** Owner and admin approve, or change, the main speciality of every treatment, procedure and test. */
export function SpecialityMapAdmin() {
  const [map, setMap] = useState<SpecialityMap | null>(null);
  const [loadError, setLoadError] = useState("");
  const [edits, setEdits] = useState<Record<string, string | null>>({}); // id → chosen speciality (null = none)
  const [view, setView] = useState<View>("todo");
  const [type, setType] = useState("all");
  const [search, setSearch] = useState("");
  const { busy, message, run } = useAction();

  const load = () => request<SpecialityMap>("GET").then(setMap).catch((e: Error) => setLoadError(e.message));
  useEffect(() => { void load(); }, []);

  const titleById = useMemo(() => new Map((map?.specialties ?? []).map((s) => [s.id, s.title])), [map]);
  const chosen = (item: SpecialityMapItem) => (item.id in edits ? edits[item.id] : item.currentId);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (map?.items ?? []).filter((item) => {
      if (view === "todo" && item.currentId) return false;
      if (view === "approved" && !item.currentId) return false;
      if (type !== "all" && item.type !== type) return false;
      return !needle || item.title.toLowerCase().includes(needle);
    });
  }, [map, view, type, search]);

  const approvedCount = (map?.items ?? []).filter((item) => item.currentId).length;
  const total = map?.items.length ?? 0;
  const pending = Object.keys(edits).length;

  const acceptProposals = () => {
    const next = { ...edits };
    for (const item of visible) if (!item.currentId && item.draftId && !(item.id in next)) next[item.id] = item.draftId;
    setEdits(next);
  };

  const save = () =>
    run(async () => {
      await request("PUT", { assignments: Object.entries(edits).map(([id, specialityId]) => ({ id, specialityId })) });
      setEdits({});
      await load();
    }, `Saved ${pending} change${pending === 1 ? "" : "s"}`);

  if (loadError) return <div className="p-4 pt-20 lg:p-6"><Notice message={{ ok: false, text: loadError }} /></div>;
  if (!map) return <div className="p-4 pt-20 lg:p-6 text-sm text-slate-500">Loading…</div>;

  return (
    <div className="p-4 pt-20 lg:p-6 space-y-4 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Specialities</h1>
        <p className="text-sm text-slate-600 mt-1">
          Each treatment, procedure and test belongs to one main speciality. A proposal is shown; nothing changes until you save.
          <strong className="ml-1">{approvedCount} of {total} approved.</strong>
        </p>
      </div>

      <div className={`${cardClass} space-y-3`}>
        <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Show">
          {([["todo", "To approve"], ["approved", "Approved"], ["all", "All"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
              className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap ${view === id ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-700"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={inputClass} type="search" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search by name" />
          <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)} aria-label="Kind of item">
            <option value="all">All kinds</option>
            {Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={ghostClass} onClick={acceptProposals} disabled={busy}>Use the proposal for everything shown</button>
          <button type="button" className={buttonClass} onClick={save} disabled={busy || pending === 0}>
            {busy ? "Saving…" : pending ? `Save ${pending} change${pending === 1 ? "" : "s"}` : "Nothing to save"}
          </button>
          {pending > 0 && <button type="button" className={ghostClass} onClick={() => setEdits({})} disabled={busy}>Discard</button>}
        </div>
        <Notice message={message} />
      </div>

      <ul className="space-y-2" aria-label="Items">
        {visible.length === 0 && <li className="text-sm text-slate-500 p-4">Nothing here.</li>}
        {visible.map((item) => {
          const value = chosen(item);
          const proposed = item.draftId ? titleById.get(item.draftId) : null;
          const changed = item.id in edits;
          return (
            <li key={item.id} className={`${cardClass} flex flex-col gap-2 sm:flex-row sm:items-center ${changed ? "ring-2 ring-teal-300" : ""}`}>
              <div className="min-w-0 sm:flex-1">
                <p className="font-semibold text-slate-800">{item.title}</p>
                <p className="text-xs text-slate-500">
                  {TYPE_LABEL[item.type] ?? item.type}
                  {proposed && !item.currentId && <> · proposed: <span className="font-medium">{proposed}</span></>}
                </p>
              </div>
              <select
                className={`${inputClass} sm:w-72`}
                aria-label={`Speciality for ${item.title}`}
                value={value ?? ""}
                onChange={(e) => setEdits((prev) => ({ ...prev, [item.id]: e.target.value || null }))}
              >
                <option value="">— none —</option>
                {map.specialties.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
