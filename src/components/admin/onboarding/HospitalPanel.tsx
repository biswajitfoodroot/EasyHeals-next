"use client";

import { useEffect, useState } from "react";

import { buttonClass, cardClass, ghostClass, inputClass } from "@/components/medical-tourism/admin/shared";
import { ACTIVITY_KINDS, AGREEMENT_LABEL, OUTREACH_STAGES, STAGE_LABEL, originLabel, type AgreementState, type Stage } from "@/lib/onboarding/rules";
import { BASE, call, day } from "./api";

type Terms = {
  domestic: boolean; international: boolean; domesticPercent: number | null; internationalPercent: number | null;
  services: string | null; deskContact: string | null; answerHours: string | null; patientPromises: string | null;
  validFrom: string | null; validUntil: string | null; documentName?: string | null; hasDocument?: boolean;
};

type Record_ = {
  hospital: { name: string; city: string; state: string | null; addressLine1: string | null; type: string | null; source: string; phone: string | null; email: string | null; website: string | null; crmHospitalId: string | null };
  awaitingApproval: boolean;
  contacts: { name: string; designation: string | null; phone: string | null; email: string | null; from: string }[];
  agreement: { state: AgreementState; tierCode: string | null } | null;
  stage: Stage;
  outreach: { stage: string; advisorUserId: string | null; nextFollowUpAt: string | null; declinedReason: string | null } | null;
  terms: Terms | null;
  crm: { crmContactPerson: string | null; crmContactPhone: string | null; crmContactEmail: string | null; mismatch: string | null; pushStatus: string | null; pushMessage: string | null; pushedAt: string | null; checkedAt: string | null } | null;
  activities: { id: string; kind: string; note: string | null; createdAt: string; by: string | null }[];
  missing: string[];
  advisors: { id: string; name: string }[];
  me: { seesAll: boolean; role: string };
};

const NEW_TERMS: Terms = { domestic: true, international: true, domesticPercent: null, internationalPercent: null, services: null, deskContact: null, answerHours: null, patientPromises: null, validFrom: null, validUntil: null };

const label = "block text-xs font-semibold text-slate-600 mb-1";

/** One hospital's record: outreach, activity log, agreement card and CRM link. */
export function HospitalPanel({ hospitalId, onClose, onChanged }: { hospitalId: string; onClose: () => void; onChanged: () => void }) {
  const [record, setRecord] = useState<Record_ | null>(null);
  const [terms, setTerms] = useState<Terms>(NEW_TERMS);
  const [outreach, setOutreach] = useState({ stage: "listed", nextFollowUp: "", declinedReason: "" });
  const [activity, setActivity] = useState({ kind: "call", note: "" });
  const [tier, setTier] = useState("partner");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    call<Record_>(`/${hospitalId}`)
      .then((r) => {
        setRecord(r);
        setTerms(r.terms ?? NEW_TERMS);
        setOutreach({ stage: r.outreach?.stage ?? "listed", nextFollowUp: r.outreach?.nextFollowUpAt?.slice(0, 10) ?? "", declinedReason: r.outreach?.declinedReason ?? "" });
        if (r.agreement?.tierCode) setTier(r.agreement.tierCode);
      })
      .catch((e: Error) => setError(e.message));
  }, [hospitalId, version]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  async function run(action: () => Promise<{ message?: string }>, done: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await action();
      setMessage(result.message ?? done);
      setVersion((v) => v + 1);
      onChanged();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const patch = (body: unknown, done: string) => run(() => call(`/${hospitalId}`, "PATCH", body), done);

  const admin = record?.me.role === "owner" || record?.me.role === "admin";
  const signed = record?.agreement?.state === "signed";
  const termField = (key: "services" | "deskContact" | "answerHours" | "patientPromises", title: string) => (
    <div>
      <label className={label} htmlFor={key}>{title}</label>
      <textarea id={key} rows={2} value={terms[key] ?? ""} onChange={(e) => setTerms({ ...terms, [key]: e.target.value })} className={inputClass} />
    </div>
  );
  const scope = (flag: "domestic" | "international", percent: "domesticPercent" | "internationalPercent", title: string) => (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex min-h-[44px] w-52 items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={terms[flag]} onChange={(e) => setTerms({ ...terms, [flag]: e.target.checked })} /> {title}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input aria-label={`${title}: percentage`} type="number" min={0} max={100} step="0.5" disabled={!terms[flag]} value={terms[percent] ?? ""}
          onChange={(e) => setTerms({ ...terms, [percent]: e.target.value === "" ? null : Number(e.target.value) })} className={`${inputClass} w-28`} />
        %
      </label>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={record?.hospital.name ?? "Hospital"} onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-2xl space-y-4 overflow-y-auto bg-slate-50 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{record?.hospital.name ?? "Loading…"}</h2>
            {record && <p className="text-sm text-slate-600">{record.hospital.city} · {originLabel(record.hospital.source)} · {STAGE_LABEL[record.stage]}</p>}
          </div>
          <button type="button" onClick={onClose} className={ghostClass}>Close</button>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800">{message}</p>}

        {record && (
          <>
            {record.awaitingApproval && (
              <section className="space-y-3 rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
                <h3 className="font-semibold">Waiting for approval</h3>
                <p className="text-sm text-slate-700">The hospital registered itself. Patients cannot see it yet. Check the contact below, then decide.</p>
                {admin ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => {
                      if (window.confirm(`Approve ${record.hospital.name}? It will appear on the public website.`)) void patch({ registration: "approve" }, "Approved. The hospital is now on the website.");
                    }}>Approve listing</button>
                    <button type="button" disabled={busy} className={ghostClass} onClick={() => {
                      if (window.confirm(`Reject ${record.hospital.name}? It will stay hidden.`)) void run(async () => { await call(`/${hospitalId}`, "PATCH", { registration: "reject" }); onClose(); return {}; }, "Rejected");
                    }}>Reject</button>
                  </div>
                ) : <p className="text-sm text-amber-800">The owner or an admin can approve it.</p>}
              </section>
            )}

            <section className={`${cardClass} space-y-3`}>
              <h3 className="font-semibold">Contact details</h3>
              <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
                <dt className="text-slate-500">Hospital phone</dt>
                <dd>{record.hospital.phone ? <a className="text-teal-700 underline" href={`tel:${record.hospital.phone.split(",")[0]!.replace(/[^\d+]/g, "")}`}>{record.hospital.phone}</a> : "Not given"}</dd>
                <dt className="text-slate-500">Hospital email</dt>
                <dd className="break-all">{record.hospital.email ? <a className="text-teal-700 underline" href={`mailto:${record.hospital.email}`}>{record.hospital.email}</a> : "Not given"}</dd>
                <dt className="text-slate-500">Website</dt>
                <dd className="break-all">{record.hospital.website && /^https?:\/\//i.test(record.hospital.website) ? <a className="text-teal-700 underline" href={record.hospital.website} target="_blank" rel="noreferrer">{record.hospital.website}</a> : record.hospital.website || "Not given"}</dd>
                <dt className="text-slate-500">Address</dt>
                <dd>{[record.hospital.addressLine1, record.hospital.city, record.hospital.state].filter(Boolean).join(", ")}</dd>
              </dl>
              <h4 className="border-t border-slate-100 pt-2 text-sm font-semibold">People</h4>
              <ul className="space-y-2">
                {record.contacts.length === 0 && <li className="text-sm text-slate-500">Nobody from the hospital has registered or claimed it.</li>}
                {record.contacts.map((c, i) => (
                  <li key={i} className="text-sm">
                    <span className="font-semibold">{c.name}</span>{c.designation ? `, ${c.designation}` : ""} <span className="text-xs text-slate-500">· {c.from}</span>
                    <div className="flex flex-wrap gap-x-4">
                      {c.phone && <a className="inline-flex min-h-[44px] items-center text-teal-700 underline" href={`tel:${c.phone}`}>{c.phone}</a>}
                      {c.email && <a className="inline-flex min-h-[44px] items-center break-all text-teal-700 underline" href={`mailto:${c.email}`}>{c.email}</a>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className={`${cardClass} space-y-3`}>
              <h3 className="font-semibold">Follow-up</h3>
              {record.me.seesAll && (
                <div>
                  <label className={label} htmlFor="advisor">Advisor</label>
                  <select id="advisor" disabled={busy} value={record.outreach?.advisorUserId ?? ""} onChange={(e) => void patch({ outreach: { advisorUserId: e.target.value || null } }, "Advisor saved")} className={inputClass}>
                    <option value="">Not assigned</option>
                    {record.advisors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="stage">Stage</label>
                  <select id="stage" disabled={signed} value={outreach.stage} onChange={(e) => setOutreach({ ...outreach, stage: e.target.value })} className={inputClass}>
                    {OUTREACH_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="followUp">{outreach.stage === "declined" ? "Try again on" : "Next follow-up"}</label>
                  <input id="followUp" type="date" value={outreach.nextFollowUp} onChange={(e) => setOutreach({ ...outreach, nextFollowUp: e.target.value })} className={inputClass} />
                </div>
              </div>
              {outreach.stage === "declined" && (
                <div>
                  <label className={label} htmlFor="reason">Why did they decline?</label>
                  <input id="reason" value={outreach.declinedReason} onChange={(e) => setOutreach({ ...outreach, declinedReason: e.target.value })} className={inputClass} />
                </div>
              )}
              <button type="button" disabled={busy} className={buttonClass}
                onClick={() => void patch({ outreach: { stage: signed ? undefined : outreach.stage, nextFollowUp: outreach.nextFollowUp || null, ...(outreach.stage === "declined" ? { declinedReason: outreach.declinedReason } : {}) } }, "Follow-up saved")}>
                Save follow-up
              </button>
            </section>

            <section className={`${cardClass} space-y-3`}>
              <h3 className="font-semibold">Activity</h3>
              <p className="text-xs text-amber-700">Do not write patient names, phone numbers or health details here.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select aria-label="Type of activity" value={activity.kind} onChange={(e) => setActivity({ ...activity, kind: e.target.value })} className={`${inputClass} sm:w-32`}>
                  {ACTIVITY_KINDS.map((k) => <option key={k} value={k}>{k[0]!.toUpperCase() + k.slice(1)}</option>)}
                </select>
                <input aria-label="What happened" placeholder="What happened?" value={activity.note} onChange={(e) => setActivity({ ...activity, note: e.target.value })} className={inputClass} />
                <button type="button" disabled={busy || !activity.note.trim()} className={buttonClass}
                  onClick={() => void patch({ outreach: { activity } }, "Activity added").then(() => setActivity((a) => ({ ...a, note: "" })))}>
                  Add
                </button>
              </div>
              <ul className="space-y-2">
                {record.activities.length === 0 && <li className="text-sm text-slate-500">Nothing recorded yet.</li>}
                {record.activities.map((a) => (
                  <li key={a.id} className="border-t border-slate-100 pt-2 text-sm">
                    <span className="font-semibold capitalize">{a.kind}</span> · {day(a.createdAt)}{a.by ? ` · ${a.by}` : ""}
                    <div className="text-slate-700">{a.note}</div>
                  </li>
                ))}
              </ul>
            </section>

            <section className={`${cardClass} space-y-3`}>
              <h3 className="font-semibold">Agreement: {AGREEMENT_LABEL[record.agreement?.state ?? "none"]}{record.agreement?.tierCode ? ` · ${record.agreement.tierCode}` : ""}</h3>
              <p className="text-xs text-slate-500">Network for each group only while it is ticked.</p>
              {scope("domestic", "domesticPercent", "Patients in India")}
              {scope("international", "internationalPercent", "International patients")}
              {termField("services", "Services and specialities covered")}
              {termField("deskContact", "Booking desk contact")}
              {termField("answerHours", "Answer hours")}
              {termField("patientPromises", "Promised to patients (discounts, price estimates…)")}
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="from">Valid from</label>
                  <input id="from" type="date" value={terms.validFrom ?? ""} onChange={(e) => setTerms({ ...terms, validFrom: e.target.value || null })} className={inputClass} />
                </div>
                <div>
                  <label className={label} htmlFor="until">Valid until (blank: no end)</label>
                  <input id="until" type="date" value={terms.validUntil ?? ""} onChange={(e) => setTerms({ ...terms, validUntil: e.target.value || null })} className={inputClass} />
                </div>
              </div>
              <button type="button" disabled={busy} className={buttonClass} onClick={() => {
                const { domestic, international, domesticPercent, internationalPercent, services, deskContact, answerHours, patientPromises, validFrom, validUntil } = terms;
                void patch({ terms: { domestic, international, domesticPercent, internationalPercent, services, deskContact, answerHours, patientPromises, validFrom, validUntil } }, "Terms saved");
              }}>Save terms</button>

              <div className="border-t border-slate-100 pt-3">
                <label className={label} htmlFor="paper">Signed document (PDF, JPG or PNG, up to 4 MB)</label>
                <input id="paper" type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} className="block w-full text-sm" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const form = new FormData();
                  form.append("file", file);
                  void run(() => call(`/${hospitalId}/document`, "POST", form), "Document uploaded");
                }} />
                {record.terms?.hasDocument && <a href={`${BASE}/${hospitalId}/document`} className="mt-2 inline-block text-sm font-semibold text-teal-700 underline">Download {record.terms.documentName}</a>}
              </div>

              {!signed && (
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  {record.missing.length > 0
                    ? <p className="text-sm text-amber-800">Before this hospital can sign, add: {record.missing.join(", ")}.</p>
                    : <p className="text-sm text-teal-800">Complete. Send it to the hospital to accept online.</p>}
                  {admin && (
                    <div className="flex gap-2">
                      <select aria-label="Network tier" value={tier} onChange={(e) => setTier(e.target.value)} className={`${inputClass} w-36`}>
                        <option value="basic">Basic</option><option value="partner">Partner</option><option value="premium">Premium</option>
                      </select>
                      <button type="button" disabled={busy || record.missing.length > 0} className={buttonClass} onClick={() => void patch({ send: { tierCode: tier } }, "Agreement sent to the hospital")}>
                        Send to hospital
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className={`${cardClass} space-y-2`}>
              <h3 className="font-semibold">CRM</h3>
              <p className="text-sm">{record.hospital.crmHospitalId ? "Linked to the CRM." : "Not linked to the CRM."}</p>
              {record.crm?.crmContactPerson || record.crm?.crmContactPhone || record.crm?.crmContactEmail
                ? <p className="text-sm text-slate-700">CRM contact desk: {[record.crm.crmContactPerson, record.crm.crmContactPhone, record.crm.crmContactEmail].filter(Boolean).join(" · ")}</p> : null}
              {record.crm?.mismatch && <p className="text-sm text-amber-800">{record.crm.mismatch}</p>}
              {record.crm?.pushStatus && <p className="text-xs text-slate-500">Last send: {record.crm.pushStatus} · {record.crm.pushMessage}</p>}
              {admin && !record.awaitingApproval && (
                <button type="button" disabled={busy} className={ghostClass} onClick={() => {
                  const ok = window.confirm(`Send ${record.hospital.name} to the CRM?\n\nIf it is not there, the CRM gets its name, address, website and contact. If it is there, nothing in it is changed.${signed ? " A payout rule is added only if the CRM has none and one percentage applies." : ""}`);
                  if (ok) void run(() => call("/crm", "POST", { action: "send", hospitalId }), "Sent");
                }}>Send to CRM</button>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
