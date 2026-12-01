"use client";

import { useState } from "react";

import { MT_NEED_IDS, MT_RESTRICTED_TREATMENTS, MT_TREATMENT_IDS } from "@/lib/medical-tourism/options";

import { apiRequest, buttonClass, cardClass, Field, ghostClass, inputClass, Notice, useAction, useResource } from "./shared";

type Accreditation = { type: "NABH" | "JCI"; number?: string; validUntil: string; verifiedOn: string };

export type Profile = {
  ready: boolean; consentBy: string | null; consentOn: string | null; deskPhone: string | null; deskEmail: string | null;
  languages: string[]; services: string[]; accreditations: Accreditation[];
};

type Hospital = { id: string; name: string; city: string; isActive: boolean; profile: Profile | null };

type PriceRow = {
  price: { id: string; hospitalId: string; treatmentId: string; minAmount: number; maxAmount: number; currency: string; validUntil: string };
  hospitalName: string;
};

const PRICED_TREATMENTS = MT_TREATMENT_IDS.filter((id) => id !== "other" && id !== "not-sure" && !MT_RESTRICTED_TREATMENTS.includes(id));

export function Hospitals() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error, reload } = useResource<{ data: Hospital[] }>(`/hospitals?q=${encodeURIComponent(query)}`);
  const hospital = data?.data.find((item) => item.id === selected);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">A hospital is shown to patients only when it is marked ready with consent, is active, and is in Delhi, Mumbai, Chennai, Bangalore, Hyderabad or Kolkata.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSelected(null); setQuery(search); }}>
        <input className={inputClass} placeholder="Search hospital name" aria-label="Search hospital name" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className={buttonClass} type="submit">Search</button>
      </form>
      {error && <Notice message={{ ok: false, text: error }} />}
      <ul className="space-y-2">
        {data?.data.map((item) => (
          <li key={item.id}>
            <button type="button" className={`${cardClass} w-full text-left flex flex-wrap gap-2 items-center min-h-[44px]`} aria-expanded={selected === item.id} onClick={() => setSelected(selected === item.id ? null : item.id)}>
              <span className="font-semibold text-sm">{item.name}</span>
              <span className="text-sm text-slate-500">{item.city}</span>
              {!item.isActive && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100">Inactive</span>}
              {item.profile?.ready && <span className="text-xs px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">International-ready</span>}
            </button>
          </li>
        ))}
      </ul>
      {hospital && <ProfileForm key={hospital.id} hospital={hospital} onSaved={reload} />}
      {hospital && <Prices key={`price-${hospital.id}`} hospitalId={hospital.id} />}
    </div>
  );
}

export function ProfileForm({ hospital, onSaved }: { hospital: Hospital; onSaved: () => void }) {
  const current = hospital.profile;
  const find = (type: Accreditation["type"]) => current?.accreditations.find((item) => item.type === type);
  const blank = (type: Accreditation["type"]) => ({
    number: find(type)?.number ?? "",
    validUntil: find(type)?.validUntil ?? "",
    verifiedOn: find(type)?.verifiedOn ?? "",
  });
  const [form, setForm] = useState({
    ready: current?.ready ?? false,
    consentBy: current?.consentBy ?? "",
    consentOn: current?.consentOn ?? "",
    deskPhone: current?.deskPhone ?? "",
    deskEmail: current?.deskEmail ?? "",
    languages: current?.languages.join(", ") ?? "English",
    services: current?.services ?? [],
    NABH: blank("NABH"),
    JCI: blank("JCI"),
  });
  const set = (patch: Partial<typeof form>) => setForm((value) => ({ ...value, ...patch }));
  const { busy, message, run } = useAction();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const { NABH, JCI, languages, ...rest } = form;
    const accreditations = ([["NABH", NABH], ["JCI", JCI]] as const)
      .filter(([, value]) => value.validUntil && value.verifiedOn)
      .map(([type, value]) => ({ type, ...value }));
    const saved = await run(() => apiRequest("/hospitals", "PUT", {
      hospitalId: hospital.id,
      ...rest,
      languages: languages.split(",").map((item) => item.trim()).filter(Boolean),
      accreditations,
    }));
    if (saved) onSaved();
  }

  return (
    <form className={`${cardClass} space-y-3`} onSubmit={(e) => void save(e)}>
      <h2 className="font-bold">International profile: {hospital.name}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Consent given by (name and role)"><input className={inputClass} value={form.consentBy} onChange={(e) => set({ consentBy: e.target.value })} /></Field>
        <Field label="Consent date"><input className={inputClass} type="date" value={form.consentOn} onChange={(e) => set({ consentOn: e.target.value })} /></Field>
        <Field label="International desk phone (+ country code)"><input className={inputClass} value={form.deskPhone} onChange={(e) => set({ deskPhone: e.target.value })} /></Field>
        <Field label="International desk email"><input className={inputClass} type="email" value={form.deskEmail} onChange={(e) => set({ deskEmail: e.target.value })} /></Field>
        <Field label="Languages (comma separated)"><input className={inputClass} value={form.languages} onChange={(e) => set({ languages: e.target.value })} /></Field>
      </div>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-xs font-semibold text-slate-600 mb-1">Services the hospital has confirmed</legend>
        {MT_NEED_IDS.map((id) => (
          <label key={id} className="flex items-center gap-2 text-sm min-h-[44px]">
            <input type="checkbox" checked={form.services.includes(id)} onChange={(e) => set({ services: e.target.checked ? [...form.services, id] : form.services.filter((s) => s !== id) })} />
            {id}
          </label>
        ))}
      </fieldset>
      {(["NABH", "JCI"] as const).map((type) => (
        <fieldset key={type} className="grid gap-3 sm:grid-cols-3">
          <legend className="text-xs font-semibold text-slate-600 mb-1">{type} accreditation (leave blank if none)</legend>
          <Field label="Number"><input className={inputClass} value={form[type].number} onChange={(e) => set({ [type]: { ...form[type], number: e.target.value } })} /></Field>
          <Field label="Valid until"><input className={inputClass} type="date" value={form[type].validUntil} onChange={(e) => set({ [type]: { ...form[type], validUntil: e.target.value } })} /></Field>
          <Field label="Verified on"><input className={inputClass} type="date" value={form[type].verifiedOn} onChange={(e) => set({ [type]: { ...form[type], verifiedOn: e.target.value } })} /></Field>
        </fieldset>
      ))}
      <label className="flex items-center gap-2 text-sm font-semibold min-h-[44px]">
        <input type="checkbox" checked={form.ready} onChange={(e) => set({ ready: e.target.checked })} />
        Show this hospital to international patients
      </label>
      <Notice message={message} />
      <button className={buttonClass} disabled={busy} type="submit">Save profile</button>
    </form>
  );
}

function Prices({ hospitalId }: { hospitalId: string }) {
  const { data, error, reload } = useResource<{ data: PriceRow[] }>("/prices");
  const [form, setForm] = useState({
    treatmentId: PRICED_TREATMENTS[0] as string, minAmount: "", maxAmount: "", currency: "INR",
    inclusions: "", exclusions: "", approvedBy: "", approvedOn: "", validUntil: "",
  });
  const set = (patch: Partial<typeof form>) => setForm((value) => ({ ...value, ...patch }));
  const { busy, message, run } = useAction();
  const rows = data?.data.filter((row) => row.price.hospitalId === hospitalId) ?? [];

  return (
    <div className={`${cardClass} space-y-3`}>
      <h2 className="font-bold">Indicative price ranges</h2>
      <p className="text-sm text-slate-600">Enter only ranges the hospital has approved. Transplant and fertility ranges are never shown.</p>
      {error && <Notice message={{ ok: false, text: error }} />}
      <ul className="space-y-1">
        {rows.map(({ price }) => (
          <li key={price.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span>{price.treatmentId}: {price.currency} {price.minAmount.toLocaleString("en-IN")} – {price.maxAmount.toLocaleString("en-IN")}, valid until {price.validUntil}</span>
            <button type="button" className={ghostClass} disabled={busy} onClick={() => void run(() => apiRequest("/prices", "DELETE", { id: price.id }), "Removed").then((ok) => { if (ok) reload(); })}>Remove</button>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => apiRequest("/prices", "PUT", { hospitalId, ...form, minAmount: Number(form.minAmount), maxAmount: Number(form.maxAmount) }))
            .then((ok) => { if (ok) reload(); });
        }}
      >
        <Field label="Treatment">
          <select className={inputClass} value={form.treatmentId} onChange={(e) => set({ treatmentId: e.target.value })}>
            {PRICED_TREATMENTS.map((id) => <option key={id} value={id}>{id}</option>)}
          </select>
        </Field>
        <Field label="Minimum"><input className={inputClass} type="number" min={1} step={1} required value={form.minAmount} onChange={(e) => set({ minAmount: e.target.value })} /></Field>
        <Field label="Maximum"><input className={inputClass} type="number" min={1} step={1} required value={form.maxAmount} onChange={(e) => set({ maxAmount: e.target.value })} /></Field>
        <Field label="Currency">
          <select className={inputClass} value={form.currency} onChange={(e) => set({ currency: e.target.value })}><option>INR</option><option>USD</option></select>
        </Field>
        <Field label="Included"><input className={inputClass} required value={form.inclusions} onChange={(e) => set({ inclusions: e.target.value })} /></Field>
        <Field label="Not included"><input className={inputClass} required value={form.exclusions} onChange={(e) => set({ exclusions: e.target.value })} /></Field>
        <Field label="Approved by (hospital)"><input className={inputClass} required value={form.approvedBy} onChange={(e) => set({ approvedBy: e.target.value })} /></Field>
        <Field label="Approved on"><input className={inputClass} type="date" required value={form.approvedOn} onChange={(e) => set({ approvedOn: e.target.value })} /></Field>
        <Field label="Valid until"><input className={inputClass} type="date" required value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></Field>
        <div className="sm:col-span-3 space-y-2">
          <Notice message={message} />
          <button className={buttonClass} disabled={busy} type="submit">Save range</button>
        </div>
      </form>
    </div>
  );
}
