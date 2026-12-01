"use client";

import { useState } from "react";

import { MT_COUNTRY_IDS } from "@/lib/medical-tourism/options";

import { apiRequest, buttonClass, cardClass, Field, ghostClass, inputClass, Notice, useAction, useResource } from "./shared";

type PartnerRequest = {
  id: string; ref: string; name: string; organisation: string | null; countryId: string; city: string; languages: string;
  phone: string; email: string | null; message: string | null; status: string; createdAt: string;
};

type Partner = {
  id: string; countryId: string; name: string; city: string; languages: string; phone: string;
  whatsapp: string | null; email: string | null; authorisedOn: string; consentOn: string; active: boolean;
};

const REQUEST_STATUSES = ["new", "contacted", "approved", "rejected"];
const COUNTRIES = MT_COUNTRY_IDS.filter((id) => id !== "other");

const EMPTY = {
  id: "", countryId: COUNTRIES[0] as string, name: "", city: "", languages: "", phone: "", whatsapp: "", email: "",
  authorisedOn: "", consentOn: "", active: true,
};

export function Partners() {
  const requests = useResource<{ data: PartnerRequest[] }>("/partner-requests");
  const partners = useResource<{ data: Partner[] }>("/partners");
  const [form, setForm] = useState(EMPTY);
  const set = (patch: Partial<typeof EMPTY>) => setForm((value) => ({ ...value, ...patch }));
  const { busy, message, run } = useAction();

  function fill(values: Partial<typeof EMPTY>) {
    setForm({ ...EMPTY, ...values });
    document.getElementById("mt-partner-form")?.scrollIntoView();
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const { id, ...rest } = form;
    const saved = await run(() => apiRequest("/partners", "PUT", id ? { id, ...rest } : rest));
    if (saved) {
      setForm(EMPTY);
      partners.reload();
    }
  }

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h2 className="font-bold">Requests to become a partner</h2>
        <p className="text-sm text-slate-600">A request is never shown to patients. Add an authorised partner below after checking it.</p>
        {requests.error && <Notice message={{ ok: false, text: requests.error }} />}
        {requests.data?.data.length === 0 && <p className="text-sm text-slate-500">No requests yet.</p>}
        <ul className="space-y-2">
          {requests.data?.data.map((item) => (
            <li key={item.id} className={`${cardClass} text-sm space-y-1`}>
              <p className="flex flex-wrap gap-2 items-center">
                <span className="font-mono font-semibold">{item.ref}</span>
                <span className="font-semibold">{item.name}</span>
                {item.organisation && <span>{item.organisation}</span>}
                <span className="text-slate-500">{item.city}, {item.countryId} · {new Date(item.createdAt).toLocaleDateString("en-IN")}</span>
              </p>
              <p>
                <a className="text-teal-700 underline" href={`tel:${item.phone}`}>{item.phone}</a>
                {item.email && <> · <a className="text-teal-700 underline" href={`mailto:${item.email}`}>{item.email}</a></>}
                {" · "}Languages: {item.languages}
              </p>
              {item.message && <p className="text-slate-600">{item.message}</p>}
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Status">
                  <select
                    className={inputClass}
                    value={item.status}
                    disabled={busy}
                    onChange={(e) => void run(() => apiRequest("/partner-requests", "PATCH", { id: item.id, status: e.target.value })).then((ok) => { if (ok) requests.reload(); })}
                  >
                    {REQUEST_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </Field>
                {item.countryId !== "other" && (
                  <button
                    type="button"
                    className={ghostClass}
                    onClick={() => fill({ countryId: item.countryId, name: item.organisation ?? item.name, city: item.city, languages: item.languages, phone: item.phone, email: item.email ?? "" })}
                  >
                    Use details for a new partner
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">Authorised partners</h2>
        {partners.error && <Notice message={{ ok: false, text: partners.error }} />}
        <ul className="space-y-2">
          {partners.data?.data.map((item) => (
            <li key={item.id} className={`${cardClass} flex flex-wrap items-center gap-2 text-sm`}>
              <span className="font-semibold">{item.name}</span>
              <span className="text-slate-500">{item.city}, {item.countryId} · {item.phone}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${item.active ? "bg-teal-100 text-teal-700" : "bg-slate-100"}`}>{item.active ? "Shown" : "Hidden"}</span>
              <button type="button" className={`${ghostClass} ms-auto`} onClick={() => fill({ ...item, whatsapp: item.whatsapp ?? "", email: item.email ?? "" })}>Edit</button>
            </li>
          ))}
        </ul>
      </section>

      <form id="mt-partner-form" className={`${cardClass} grid gap-3 sm:grid-cols-2`} onSubmit={(e) => void save(e)}>
        <h2 className="font-bold sm:col-span-2">{form.id ? "Edit partner" : "Add partner"}</h2>
        <Field label="Country">
          <select className={inputClass} value={form.countryId} onChange={(e) => set({ countryId: e.target.value })}>
            {COUNTRIES.map((id) => <option key={id} value={id}>{id}</option>)}
          </select>
        </Field>
        <Field label="Name"><input className={inputClass} required value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="City"><input className={inputClass} required value={form.city} onChange={(e) => set({ city: e.target.value })} /></Field>
        <Field label="Languages"><input className={inputClass} required value={form.languages} onChange={(e) => set({ languages: e.target.value })} /></Field>
        <Field label="Phone (+ country code)"><input className={inputClass} required value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
        <Field label="WhatsApp (+ country code)"><input className={inputClass} value={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} /></Field>
        <Field label="Email"><input className={inputClass} type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Authorised on"><input className={inputClass} type="date" required value={form.authorisedOn} onChange={(e) => set({ authorisedOn: e.target.value })} /></Field>
        <Field label="Consent to publish contact details, given on"><input className={inputClass} type="date" required value={form.consentOn} onChange={(e) => set({ consentOn: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold min-h-[44px]">
          <input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
          Show to patients
        </label>
        <div className="sm:col-span-2 space-y-2">
          <Notice message={message} />
          <div className="flex gap-2">
            <button className={buttonClass} disabled={busy} type="submit">Save partner</button>
            {form.id && <button className={ghostClass} type="button" onClick={() => setForm(EMPTY)}>Cancel edit</button>}
          </div>
        </div>
      </form>
    </div>
  );
}
