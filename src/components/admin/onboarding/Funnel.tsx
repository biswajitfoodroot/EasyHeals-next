"use client";

import { useEffect, useState } from "react";

import { cardClass } from "@/components/medical-tourism/admin/shared";
import type { DemandRow } from "@/lib/demand-report";
import type { OnboardingRow } from "@/lib/onboarding/data";
import { STAGES, STAGE_LABEL, type FunnelRow } from "@/lib/onboarding/rules";
import { call } from "./api";

type Reply = { byCity: FunnelRow[]; byOrigin: FunnelRow[]; gaps: DemandRow[]; askedFor: OnboardingRow[] };

function Table({ title, first, rows }: { title: string; first: string; rows: FunnelRow[] }) {
  return (
    <div className={`${cardClass} overflow-x-auto`}>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <table className="w-full text-sm">
        <thead className="text-left text-slate-600">
          <tr><th className="p-2">{first}</th><th className="p-2">Total</th>{STAGES.map((s) => <th key={s} className="p-2">{STAGE_LABEL[s]}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-slate-100">
              <td className="p-2">{r.key}</td><td className="p-2 font-semibold">{r.total}</td>
              {STAGES.map((s) => <td key={s} className="p-2">{r[s] || "—"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Hospitals per stage, and where patients ask for something the network cannot yet offer. */
export function Funnel({ onOpen }: { onOpen: (id: string) => void }) {
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    call<Reply>("?view=funnel").then(setReply).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!reply) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <section className="space-y-3">
      <div className={cardClass}>
        <h2 className="mb-2 font-semibold">Patients asked for these hospitals, not yet signed (90 days)</h2>
        {reply.askedFor.length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
        {reply.askedFor.map((r) => (
          <p key={r.id} className="text-sm">
            <button type="button" onClick={() => onOpen(r.id)} className="min-h-[44px] font-semibold text-teal-700 hover:underline">{r.name}</button>
            {" "}· {r.city} · {r.requests} requests · {STAGE_LABEL[r.stage]}
          </p>
        ))}
      </div>
      <div className={cardClass}>
        <h2 className="mb-2 font-semibold">Searches with no network hospital (30 days)</h2>
        {reply.gaps.length === 0 && <p className="text-sm text-slate-500">No gaps in the recorded searches.</p>}
        {reply.gaps.map((g) => <p key={`${g.speciality}-${g.city}`} className="text-sm">{g.speciality} in {g.city}: {g.searches} searches</p>)}
      </div>
      <Table title="By origin" first="Origin" rows={reply.byOrigin} />
      <Table title="By city" first="City" rows={reply.byCity.slice(0, 40)} />
    </section>
  );
}
