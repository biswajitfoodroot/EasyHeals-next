"use client";

import { useEffect, useRef, useState } from "react";

import { useTranslations } from "@/i18n/LocaleContext";

type Doc = { id: string; title: string | null; docType: string | null; fileType: string; docDate: string | null; uploadedAt: string | null };

const MAX_SHARED = 10;
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Optional step in the booking form: share earlier prescriptions or reports with the hospital team.
 * Lists the patient's own documents with a tick box each, and lets them add one on the spot. Only
 * the ticked ones are sent with the request. Reports the chosen ids upward.
 */
export default function SharedDocumentsPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslations();
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const kind = useRef<"prescription" | "lab_report">("prescription");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/patients/documents", { credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { data: [] }))
      .then((body: { data?: Doc[] }) => { if (!cancelled) setDocs(body.data ?? []); })
      .catch(() => { if (!cancelled) setDocs([]); });
    return () => { cancelled = true; };
  }, []);

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((item) => item !== id));
    else if (selected.length < MAX_SHARED) onChange([...selected, id]);
  };

  function choose(type: "prescription" | "lab_report") {
    kind.current = type;
    setError("");
    input.current?.click();
  }

  async function upload(file: File) {
    if (file.size > MAX_BYTES) { setError(t("bookingDocs.uploadFailed")); return; }
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("docType", kind.current);
      form.append("title", file.name.replace(/\.[^.]+$/, "").slice(0, 80));
      const response = await fetch("/api/v1/patients/documents", { method: "POST", credentials: "include", body: form });
      if (!response.ok) throw new Error("upload failed");
      // read the list again to get the new document's id, and tick it
      const listed = (await (await fetch("/api/v1/patients/documents", { credentials: "include", cache: "no-store" })).json()) as { data?: Doc[] };
      const fresh = listed.data ?? [];
      const known = new Set((docs ?? []).map((doc) => doc.id));
      setDocs(fresh);
      const added = fresh.find((doc) => !known.has(doc.id));
      if (added && selected.length < MAX_SHARED) onChange([...selected, added.id]);
    } catch {
      setError(t("bookingDocs.uploadFailed"));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  const typeLabel = (docType: string | null) =>
    docType === "prescription" ? t("bookingDocs.typePrescription")
      : docType === "lab_report" || docType === "report" ? t("bookingDocs.typeReport")
      : t("bookingDocs.typeOther");

  const button = "min-h-[44px] px-3 py-2 rounded-xl border border-emerald-300 text-emerald-800 text-xs font-semibold bg-white hover:bg-emerald-50 disabled:opacity-60";

  return (
    <fieldset className="rounded-xl border border-slate-200 p-3 space-y-2 text-start">
      <legend className="px-1 text-xs font-semibold text-slate-600">📎 {t("bookingDocs.title")}</legend>
      <p className="text-xs text-slate-500">{t("bookingDocs.intro")}</p>

      {docs === null ? (
        <p className="text-xs text-slate-400">…</p>
      ) : docs.length === 0 ? (
        <p className="text-xs text-slate-500">{t("bookingDocs.empty")}</p>
      ) : (
        <ul className="max-h-40 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-100">
          {docs.map((doc) => {
            const checked = selected.includes(doc.id);
            const disabled = !checked && selected.length >= MAX_SHARED;
            return (
              <li key={doc.id}>
                <label className={`flex items-center gap-3 px-3 min-h-[44px] cursor-pointer ${disabled ? "opacity-50" : ""}`}>
                  <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={checked} disabled={disabled} onChange={() => toggle(doc.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-slate-800 truncate">{doc.title || typeLabel(doc.docType)}</span>
                    <span className="block text-[11px] text-slate-500">
                      {typeLabel(doc.docType)}{doc.docDate || doc.uploadedAt ? ` · ${new Date(doc.docDate ?? doc.uploadedAt ?? "").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {selected.length >= MAX_SHARED && <p className="text-[11px] text-amber-700">{t("bookingDocs.limit")}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={uploading} onClick={() => choose("prescription")}>+ {t("bookingDocs.addPrescription")}</button>
        <button type="button" className={button} disabled={uploading} onClick={() => choose("lab_report")}>+ {t("bookingDocs.addReport")}</button>
        <input
          ref={input}
          type="file"
          className="hidden"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }}
        />
      </div>
      {uploading && <p className="text-xs text-slate-500" aria-live="polite">{t("bookingDocs.uploading")}</p>}
      {error && <p role="alert" className="text-xs rounded-lg px-3 py-2 bg-red-50 text-red-700 border border-red-200">{error}</p>}
    </fieldset>
  );
}
