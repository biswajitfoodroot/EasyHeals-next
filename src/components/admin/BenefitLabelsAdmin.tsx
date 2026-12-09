"use client";

import { useEffect, useState } from "react";

import { cardClass } from "@/components/medical-tourism/admin/shared";
import { dictionaries, LOCALES, type Locale } from "@/i18n/translations";
import { BENEFIT_KEYS, MAX_LABEL_LENGTH, type BenefitLabels } from "@/lib/benefit-label-rules";

/** Edit the four network benefit chips per language. Empty means "use the approved translation". */
export function BenefitLabelsAdmin() {
  const [labels, setLabels] = useState<BenefitLabels>({});
  const [locale, setLocale] = useState<Locale>("en");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/benefit-labels", { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((json: { labels?: BenefitLabels }) => setLabels(json.labels ?? {}))
      .catch(() => setMessage("Could not load the current wording."));
  }, []);

  const base = dictionaries[locale].networkMatch as Record<string, string> | undefined;

  async function save() {
    setSaving(true);
    setMessage("");
    const response = await fetch("/api/admin/benefit-labels", {
      method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ labels }),
    });
    setSaving(false);
    setMessage(response.ok ? "Saved. Pages show the new wording within 5 minutes." : "Could not save. Texts must be short, with no links or markup.");
  }

  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-6 space-y-4">
      <header>
        <h1 className="text-xl font-bold text-slate-900">Network benefit wording</h1>
        <p className="text-sm text-slate-600">The four chips shown with network providers. Leave a field empty to keep the approved translation. Do not promise discounts or guaranteed slots.</p>
      </header>
      <div className={`${cardClass} space-y-4`}>
        <label className="block text-sm font-medium text-slate-700">
          Language
          <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3">
            {LOCALES.map((l) => <option key={l.code} value={l.code}>{l.nativeLabel} ({l.code})</option>)}
          </select>
        </label>
        {BENEFIT_KEYS.map((key) => (
          <label key={key} className="block text-sm font-medium text-slate-700">
            {base?.[key] ?? key}
            <input
              value={labels[locale]?.[key] ?? ""}
              maxLength={MAX_LABEL_LENGTH}
              placeholder={base?.[key]}
              onChange={(e) => setLabels((prev) => ({ ...prev, [locale]: { ...prev[locale], [key]: e.target.value } }))}
              className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3"
            />
          </label>
        ))}
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} disabled={saving} className="min-h-11 rounded-xl bg-emerald-700 px-5 font-medium text-white disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
          {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
        </div>
      </div>
    </main>
  );
}
