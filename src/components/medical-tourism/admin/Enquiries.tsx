"use client";

import { useState } from "react";

import { MT_STATUSES } from "@/lib/medical-tourism/options";

import { apiRequest, buttonClass, cardClass, Field, ghostClass, inputClass, Notice, useAction, useResource } from "./shared";

type Sla = "replied" | "overdue" | "due_soon" | "on_time" | "not_required";

type Row = {
  id: string; ref: string; country: string; treatment: string; channel: string; language: string; status: string;
  restricted: boolean; hospitalName: string | null; createdAt: string; replyDueAt: string; sla: Sla; utmSource: string | null; utmCampaign: string | null;
  crmState?: string | null; crmRef?: string | null; crmMissing?: boolean | null; crmQueuedAt?: string | null;
};

type Crm = {
  state: string; crmRef: string | null; match: string | null; previousRef: string | null; attempts: number; lastError: string | null;
  crmStatus: string | null; crmHandler: string | null; crmSyncedAt: string | null; crmMissing: boolean;
};

type Count = { key: string; n: number };

type ListResponse = {
  data: Row[];
  hasMore: boolean;
  summary: { waiting: number; overdue: number; byStatus: Count[]; byCountry: Count[]; byTreatment: Count[]; bySource: Count[] };
  crm: { waiting: number; attention: number; missing: number; held: number; url: string | null };
};

type Detail = Row & {
  name: string; phone: string; email: string | null; preferredTime: string | null; timeZone: string | null; needs: string[];
  landingPath: string | null; referrerHost: string | null;
  crm: Crm | null;
  events: { id: string; type: string; detail: string | null; note: string | null; createdAt: string }[];
};

type Template = { key: string; title: string; body: string };

const SLA_LABEL: Record<Sla, { text: string; className: string }> = {
  overdue: { text: "Overdue", className: "bg-red-100 text-red-700" },
  due_soon: { text: "Due soon", className: "bg-amber-100 text-amber-800" },
  on_time: { text: "On time", className: "bg-green-100 text-green-700" },
  replied: { text: "Replied", className: "bg-slate-100 text-slate-600" },
  not_required: { text: "Closed", className: "bg-slate-100 text-slate-500" },
};

const when = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

const ATTENTION_MS = 30 * 60 * 1000;

function crmLabel(row: Row): { text: string; className: string } | null {
  if (!row.crmState) return null;
  if (row.crmMissing) return { text: "Missing in CRM", className: "bg-red-100 text-red-700" };
  if (row.crmState === "held") return { text: "Held: check for spam", className: "bg-red-100 text-red-700" };
  if (row.crmState === "delivered") return { text: `CRM ${row.crmRef}`, className: "bg-teal-100 text-teal-800" };
  return row.crmQueuedAt && Date.now() - new Date(row.crmQueuedAt).getTime() >= ATTENTION_MS
    ? { text: "CRM: needs attention", className: "bg-red-100 text-red-700" }
    : { text: "Sending to CRM", className: "bg-amber-100 text-amber-800" };
}

export function Enquiries() {
  const [filter, setFilter] = useState("waiting");
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = filter === "waiting" ? "waiting=1&" : filter === "all" ? "" : `status=${filter}&`;
  const { data, error, reload } = useResource<ListResponse>(`/enquiries?${query}offset=${offset}`);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={cardClass}><p className="text-xs text-slate-500">Waiting for first reply</p><p className="text-2xl font-bold">{data?.summary.waiting ?? "–"}</p></div>
        <div className={cardClass}><p className="text-xs text-slate-500">Overdue (over 12 hours)</p><p className="text-2xl font-bold text-red-600">{data?.summary.overdue ?? "–"}</p></div>
        <div className={cardClass}><p className="text-xs text-slate-500">Not yet in CRM</p><p className="text-2xl font-bold">{data?.crm.waiting ?? "–"}</p></div>
        <div className={cardClass}><p className="text-xs text-slate-500">CRM needs attention</p><p className="text-2xl font-bold text-red-600">{data ? data.crm.attention + data.crm.missing + data.crm.held : "–"}</p></div>
      </div>

      {data && !data.crm.url && <Notice message={{ ok: false, text: "The CRM connection is not set up. Queued enquiries are kept and will be sent once it is." }} />}

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Show">
          <select className={inputClass} value={filter} onChange={(e) => { setFilter(e.target.value); setOffset(0); }}>
            <option value="waiting">Waiting for reply (soonest first)</option>
            <option value="all">All</option>
            {MT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </Field>
        <button type="button" className={ghostClass} onClick={reload}>Refresh</button>
      </div>

      {error && <Notice message={{ ok: false, text: error }} />}
      {!data && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {data?.data.length === 0 && <p className="text-sm text-slate-500">No enquiries here.</p>}

      <ul className="space-y-2">
        {data?.data.map((row) => (
          <li key={row.id} className={cardClass}>
            <button type="button" className="w-full text-left flex flex-wrap items-center gap-2 min-h-[44px]" aria-expanded={openId === row.id} onClick={() => setOpenId(openId === row.id ? null : row.id)}>
              <span className="font-mono text-sm font-semibold">{row.ref}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${SLA_LABEL[row.sla].className}`}>{SLA_LABEL[row.sla].text}</span>
              {crmLabel(row) && <span className={`text-xs px-2 py-0.5 rounded-full ${crmLabel(row)!.className}`}>{crmLabel(row)!.text}</span>}
              {row.restricted && <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">Hospital-led: no price</span>}
              <span className="text-sm text-slate-600">{row.country} · {row.treatment}{row.hospitalName ? ` · ${row.hospitalName}` : ""} · {row.channel} · {row.language}</span>
              <span className="ms-auto text-xs text-slate-500">Reply by {when(row.replyDueAt)}</span>
            </button>
            {openId === row.id && <EnquiryDetail id={row.id} crmUrl={data.crm.url} onChanged={reload} />}
          </li>
        ))}
      </ul>

      <div className="flex gap-2">
        {offset > 0 && <button type="button" className={ghostClass} onClick={() => setOffset(Math.max(0, offset - 100))}>Previous</button>}
        {data?.hasMore && <button type="button" className={ghostClass} onClick={() => setOffset(offset + 100)}>Next</button>}
      </div>

      {data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([["By status", data.summary.byStatus], ["By country", data.summary.byCountry], ["By treatment", data.summary.byTreatment], ["By source", data.summary.bySource]] as const).map(([title, counts]) => (
            <div key={title} className={cardClass}>
              <p className="text-xs font-semibold text-slate-500 mb-2">{title}</p>
              <ul className="text-sm">
                {counts.map((item) => <li key={item.key} className="flex justify-between gap-2"><span>{item.key}</span><span className="font-semibold">{item.n}</span></li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EnquiryDetail({ id, crmUrl, onChanged }: { id: string; crmUrl: string | null; onChanged: () => void }) {
  const { data, error, reload } = useResource<{ data: Detail }>(`/enquiries/${id}`);
  const templates = useResource<{ data: Template[] }>("/templates");
  const { busy, message, run } = useAction();
  const [note, setNote] = useState("");
  const [templateKey, setTemplateKey] = useState("");

  if (error) return <Notice message={{ ok: false, text: error }} />;
  if (!data) return <p className="text-sm text-slate-500 py-2">Loading…</p>;
  const enquiry = data.data;
  const template = templates.data?.data.find((item) => item.key === templateKey);
  const text = template?.body.replaceAll("{name}", enquiry.name).replaceAll("{ref}", enquiry.ref) ?? "";

  async function update(body: Record<string, unknown>, done: string) {
    const saved = await run(() => apiRequest(`/enquiries/${id}`, "PATCH", body), done);
    if (saved) {
      reload();
      onChanged();
    }
    return saved;
  }

  async function sendToCrm() {
    await run(() => apiRequest(`/enquiries/${id}/crm`, "POST"), "Sent to the CRM");
    // a failed attempt also changes what is shown
    reload();
    onChanged();
  }

  return (
    <div className="mt-3 border-t border-slate-100 pt-3 space-y-3">
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">Name</dt><dd className="font-semibold">{enquiry.name}</dd></div>
        <div>
          <dt className="text-xs text-slate-500">Phone</dt>
          <dd className="flex flex-wrap gap-3">
            <a className="text-teal-700 underline" href={`tel:${enquiry.phone}`}>{enquiry.phone}</a>
            <a className="text-teal-700 underline" href={`https://wa.me/${enquiry.phone.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ""}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </dd>
        </div>
        {enquiry.email && <div><dt className="text-xs text-slate-500">Email</dt><dd><a className="text-teal-700 underline" href={`mailto:${enquiry.email}`}>{enquiry.email}</a></dd></div>}
        {enquiry.preferredTime && <div><dt className="text-xs text-slate-500">Preferred time</dt><dd>{enquiry.preferredTime} ({enquiry.timeZone})</dd></div>}
        {enquiry.hospitalName && <div><dt className="text-xs text-slate-500">Hospital chosen</dt><dd>{enquiry.hospitalName}</dd></div>}
        <div><dt className="text-xs text-slate-500">Support needed</dt><dd>{enquiry.needs.join(", ") || "None stated"}</dd></div>
        <div><dt className="text-xs text-slate-500">Came from</dt><dd>{[enquiry.utmSource, enquiry.utmCampaign, enquiry.referrerHost, enquiry.landingPath].filter(Boolean).join(" · ") || "Direct"}</dd></div>
      </dl>

      <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
        {!enquiry.crm && <p>Not queued for the CRM.</p>}
        {enquiry.crm?.state === "delivered" && (
          <>
            <p>
              CRM lead <span className="font-mono font-semibold">{enquiry.crm.crmRef}</span>
              {enquiry.crm.match === "requery" && ` · re-query of ${enquiry.crm.previousRef}`}
              {enquiry.crm.match === "shared_phone" && ` · shares a phone with ${enquiry.crm.previousRef}`}
            </p>
            <p>
              {enquiry.crm.crmSyncedAt
                ? `CRM status: ${enquiry.crm.crmStatus ?? "unknown"} · handler: ${enquiry.crm.crmHandler ?? "unassigned"} · read ${when(enquiry.crm.crmSyncedAt)}`
                : "CRM status not read yet."}
            </p>
            {enquiry.crm.crmMissing && <p className="text-red-700">This lead can no longer be found in the CRM.</p>}
          </>
        )}
        {enquiry.crm?.state === "held" && (
          <p>Held back from the CRM because it looks like an automated entry. Send it if it is a real enquiry.</p>
        )}
        {enquiry.crm?.state === "pending" && (
          <p>Waiting to be sent to the CRM · attempts: {enquiry.crm.attempts}{enquiry.crm.lastError ? ` · last problem: ${enquiry.crm.lastError}` : ""}</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {crmUrl && enquiry.crm?.state === "delivered" && <a className="text-teal-700 underline" href={`${crmUrl}/leads`} target="_blank" rel="noopener noreferrer">Open CRM leads</a>}
          {crmUrl && enquiry.crm && (enquiry.crm.state !== "delivered" || enquiry.crm.crmMissing) && (
            <button type="button" className={ghostClass} disabled={busy} onClick={() => void sendToCrm()}>
              {enquiry.crm.crmMissing ? "Send to CRM again" : "Send to CRM now"}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className={buttonClass} disabled={busy || enquiry.sla === "replied"} onClick={() => void update({ markReplied: true }, "Reply recorded")}>
          I have replied to the patient
        </button>
        <button type="button" className={ghostClass} disabled={busy} onClick={() => void update({ assignToMe: true }, "Assigned to you")}>Assign to me</button>
        <Field label="Status">
          <select className={inputClass} value={enquiry.status} disabled={busy} onChange={(e) => void update({ status: e.target.value }, "Status updated")}>
            {MT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </Field>
      </div>

      <Field label="Reply template">
        <select className={inputClass} value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
          <option value="">Choose a template</option>
          {templates.data?.data.map((item) => <option key={item.key} value={item.key}>{item.title}</option>)}
        </select>
      </Field>
      {text && (
        <div className="space-y-2">
          <p className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3">{text}</p>
          <button type="button" className={ghostClass} onClick={() => void run(() => navigator.clipboard.writeText(text), "Copied")}>Copy message</button>
        </div>
      )}

      <Field label="Add a note">
        <textarea className={inputClass} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button type="button" className={ghostClass} disabled={busy || !note.trim()} onClick={() => void update({ note }, "Note added").then((saved) => { if (saved) setNote(""); })}>Save note</button>
      <Notice message={message} />

      <ul className="text-xs text-slate-500 space-y-1">
        {enquiry.events.map((event) => (
          <li key={event.id}>{when(event.createdAt)} · {event.type}{event.detail ? ` (${event.detail})` : ""}{event.note ? `: ${event.note}` : ""}</li>
        ))}
      </ul>
    </div>
  );
}
