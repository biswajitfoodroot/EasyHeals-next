"use client";

import { useEffect, useState } from "react";

import { buttonClass, cardClass, ghostClass } from "@/components/medical-tourism/admin/shared";
import type { MatchRow } from "@/lib/onboarding/crm-sync";
import { call, day } from "./api";

type Reply = { data: MatchRow[]; remaining: number; linked: number; total: number; mismatches: { hospitalId: string; name: string; mismatch: string; checkedAt: string | null }[] };

/** Match website hospitals to the CRM, one confirmed pair at a time. Nothing is matched on its own. */
export function CrmMatching() {
  const [reply, setReply] = useState<Reply | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    call<Reply>("/crm").then((r) => { setReply(r); setError(""); }).catch((e: Error) => setError(e.message));
  }, [version]);

  async function act(body: unknown) {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await call<{ message: string }>("/crm", "POST", body);
      setMessage(result.message);
      setVersion((v) => v + 1);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }

  return (
    <section className="space-y-3">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800">{message}</p>}
      {!reply && !error && <p className="text-sm text-slate-500">Reading the CRM…</p>}
      {reply && (
        <>
          <div className={`${cardClass} flex flex-wrap items-center gap-3`}>
            <p className="text-sm"><strong>{reply.linked}</strong> of {reply.total} hospitals are linked to the CRM.</p>
            <span className="flex-1" />
            <button type="button" disabled={busy} className={ghostClass} onClick={() => void act({ action: "check" })}>Check linked hospitals now</button>
          </div>

          {reply.mismatches.length > 0 && (
            <div className={`${cardClass} space-y-2`}>
              <h2 className="font-semibold">Records that disagree</h2>
              {reply.mismatches.map((m) => <p key={m.hospitalId} className="text-sm"><strong>{m.name}</strong>: {m.mismatch} <span className="text-slate-500">({day(m.checkedAt)})</span></p>)}
            </div>
          )}

          {reply.data.map((row) => (
            <div key={row.hospitalId} className={`${cardClass} space-y-2`}>
              <p className="text-sm"><strong>{row.name}</strong> · {row.city}{row.network ? " · network hospital" : ""}</p>
              {row.suggestions.map((s) => (
                <div key={s.crmId} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1">CRM: {s.name}{s.city ? ` · ${s.city}` : ""} <span className={s.exact ? "text-teal-700" : "text-amber-700"}>({s.exact ? "same name" : "similar, check carefully"})</span></span>
                  <button type="button" disabled={busy} className={buttonClass} onClick={() => void act({ action: "confirm", hospitalId: row.hospitalId, crmId: s.crmId })}>Same hospital</button>
                  <button type="button" disabled={busy} className={ghostClass} onClick={() => void act({ action: "reject", hospitalId: row.hospitalId, crmId: s.crmId })}>Not the same</button>
                </div>
              ))}
              {row.suggestions.length === 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="flex-1 text-slate-500">Not found in the CRM.</span>
                  {row.network && (
                    <button type="button" disabled={busy} className={ghostClass}
                      onClick={() => window.confirm(`Create ${row.name} in the CRM?`) && void act({ action: "send", hospitalId: row.hospitalId })}>
                      Create in CRM
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {reply.remaining > reply.data.length && <p className="text-sm text-slate-500">Showing {reply.data.length} of {reply.remaining}. More appear as these are matched.</p>}
        </>
      )}
    </section>
  );
}
