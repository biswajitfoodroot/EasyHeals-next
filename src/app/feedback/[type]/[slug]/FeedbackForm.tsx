"use client";

import { useState, type FormEvent } from "react";

import { useTranslations } from "@/i18n/LocaleContext";

const field = "w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:ring-2 focus:ring-emerald-600";

/**
 * The shortest possible review: tap a star, optionally add words and a name, send. No sign-in.
 * It goes into the existing review queue, so nothing shows on the site until the team approves it.
 */
export function FeedbackForm({ entityType, entityId, name }: { entityType: "doctor" | "hospital"; entityId: string; name: string }) {
  const { t, locale } = useTranslations();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [who, setWho] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!rating) return setError(t("feedback.pickRating"));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, entityId, rating, body: body.trim() || undefined, patientName: who.trim() || "A patient", website }),
      });
      if (!response.ok) throw new Error();
      setDone(true);
    } catch {
      setError(t("feedback.failed"));
    }
    setBusy(false);
  }

  if (done) {
    return (
      <main dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-lg px-4 pb-24 pt-10 text-center">
        <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <h1 className="text-xl font-bold text-slate-900">{t("feedback.thanksTitle")}</h1>
          <p className="mt-2 text-slate-700">{t("feedback.thanksBody")}</p>
        </div>
      </main>
    );
  }

  return (
    <main dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-lg px-4 pb-24 pt-8">
      <p className="text-sm font-semibold text-slate-500">{entityType === "doctor" ? `Dr. ${name.replace(/^Dr\.?\s*/i, "")}` : name}</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">{t("feedback.title")}</h1>
      <p className="mt-1 text-slate-600">{t("feedback.intro")}</p>
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <div role="radiogroup" aria-label={t("feedback.pickRating")} className="flex justify-between gap-1" dir="ltr">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value}`}
              onClick={() => setRating(value)}
              className={`min-h-[56px] flex-1 rounded-lg text-4xl ${value <= rating ? "text-amber-500" : "text-slate-300"}`}
            >
              ★
            </button>
          ))}
        </div>
        <textarea aria-label={t("feedback.wordsHint")} placeholder={t("feedback.wordsHint")} rows={3} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} className={field} />
        <input aria-label={t("feedback.nameLabel")} placeholder={t("feedback.nameLabel")} autoComplete="name" maxLength={100} value={who} onChange={(e) => setWho(e.target.value)} className={field} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="min-h-[48px] w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60">{t("feedback.send")}</button>
      </form>
    </main>
  );
}
