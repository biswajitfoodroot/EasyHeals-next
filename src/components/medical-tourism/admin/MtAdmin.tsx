"use client";

import { useState } from "react";

import { Enquiries } from "./Enquiries";
import { Hospitals } from "./Hospitals";
import { Partners } from "./Partners";
import { apiRequest, buttonClass, cardClass, Field, inputClass, Notice, useAction, useResource } from "./shared";

const TABS = [
  { id: "enquiries", label: "Enquiries", managerOnly: false },
  { id: "hospitals", label: "Hospitals and prices", managerOnly: true },
  { id: "partners", label: "Local partners", managerOnly: true },
  { id: "templates", label: "Reply templates", managerOnly: true },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function MtAdmin({ canManage }: { canManage: boolean }) {
  const [tab, setTab] = useState<TabId>("enquiries");

  return (
    <div className="p-4 pt-20 lg:p-6 space-y-4 max-w-6xl">
      <h1 className="text-xl font-bold text-slate-800">Medical Tourism</h1>
      <div className="flex gap-2 overflow-x-auto" role="tablist">
        {TABS.filter((item) => canManage || !item.managerOnly).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap ${tab === item.id ? "bg-teal-600 text-white" : "bg-white border border-slate-200 text-slate-700"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === "enquiries" && <Enquiries />}
      {tab === "hospitals" && <Hospitals />}
      {tab === "partners" && <Partners />}
      {tab === "templates" && <Templates />}
    </div>
  );
}

type Template = { key: string; title: string; body: string };

function Templates() {
  const { data, error, reload } = useResource<{ data: Template[] }>("/templates");
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{"{name}"} and {"{ref}"} are filled in for each enquiry. Changes are recorded in the audit log.</p>
      {error && <Notice message={{ ok: false, text: error }} />}
      {data?.data.map((template) => <TemplateForm key={template.key} template={template} onSaved={reload} />)}
    </div>
  );
}

function TemplateForm({ template, onSaved }: { template: Template; onSaved: () => void }) {
  const [form, setForm] = useState(template);
  const { busy, message, run } = useAction();
  return (
    <form
      className={`${cardClass} space-y-2`}
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => apiRequest("/templates", "PUT", form)).then((ok) => { if (ok) onSaved(); });
      }}
    >
      <Field label="Title"><input className={inputClass} required maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
      <Field label="Message"><textarea className={inputClass} required rows={3} maxLength={1500} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
      <Notice message={message} />
      <button className={buttonClass} disabled={busy} type="submit">Save template</button>
    </form>
  );
}
