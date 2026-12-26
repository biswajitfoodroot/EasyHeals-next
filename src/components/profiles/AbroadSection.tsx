"use client";

import Link from "next/link";

import { useTranslations } from "@/i18n/LocaleContext";

const DOCTOR_QUESTIONS = [["abroad.q1", "abroad.a1"], ["abroad.q2", "abroad.a2"], ["abroad.q3", "abroad.a3"]] as const;
const HOSPITAL_QUESTIONS = [["abroad.hospitalQ1", "abroad.hospitalA1"], ["abroad.q2", "abroad.a2"], ["abroad.q3", "abroad.a3"]] as const;

/**
 * Plain, crawlable answers for patients who live outside India (the questions people type into search).
 * The same words are published as FAQ markup by the doctor page. Open to everyone: nothing here needs a login.
 */
export function AbroadSection({ kind = "doctor" }: { kind?: "doctor" | "hospital" }) {
  const { t } = useTranslations();
  const QUESTIONS = kind === "hospital" ? HOSPITAL_QUESTIONS : DOCTOR_QUESTIONS;
  return (
    <section aria-labelledby="abroad-title" className="mx-auto w-full max-w-5xl px-4 pb-28 pt-8">
      <h2 id="abroad-title" className="text-xl font-bold text-slate-900">{t("abroad.title")}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("abroad.intro")}</p>
      <div className="mt-4 space-y-3">
        {QUESTIONS.map(([q, a]) => (
          <details key={q} className="rounded-xl border border-slate-200 bg-white px-4">
            <summary className="min-h-[48px] cursor-pointer py-3 font-semibold text-slate-800">{t(q)}</summary>
            <p className="pb-4 text-sm leading-relaxed text-slate-700">{t(a)}</p>
          </details>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/visa-letter" className="inline-flex min-h-[48px] items-center rounded-lg bg-emerald-700 px-5 font-semibold text-white">{t("offers.visaTitle")}</Link>
        <Link href="/enquiry" className="inline-flex min-h-[48px] items-center rounded-lg border border-emerald-700 px-5 font-semibold text-emerald-800">{t("enquiry.link")}</Link>
      </div>
    </section>
  );
}
