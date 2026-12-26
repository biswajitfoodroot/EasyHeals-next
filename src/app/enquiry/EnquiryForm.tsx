"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { trackEnquiryConversion } from "@/components/GoogleTag";
import { trackMetaLead } from "@/components/MetaPixel";
import { useTranslations } from "@/i18n/LocaleContext";
import { COUNTRIES, findCountry, INDIA } from "@/lib/countries";
import { sendEnquiry } from "@/lib/enquiry-client";

const field = "w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:ring-2 focus:ring-emerald-600";
const label = "mb-1 block text-sm font-semibold text-slate-700";

export function EnquiryForm() {
  const { t, locale } = useTranslations();
  const [form, setForm] = useState({ name: "", phone: "", city: "", message: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ref, setRef] = useState("");
  const [country, setCountry] = useState(INDIA);
  const touchedCountry = useRef(false);

  // start from the visitor's own country
  useEffect(() => {
    fetch("/api/geo", { cache: "no-store" })
      .then((response) => response.json())
      .then((json: { country?: string | null }) => {
        const found = findCountry(json.country);
        if (found && !touchedCountry.current) setCountry(found);
      })
      .catch(() => undefined);
  }, []);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    // the city is only asked of patients in India; anyone abroad needs just a name, a number and a few words
    const needsCity = country.code === INDIA.code;
    if (form.name.trim().length < 2 || (needsCity && form.city.trim().length < 2) || form.message.trim().length < 5 || !consent) return setError(t("enquiry.incomplete"));
    setBusy(true);
    setError("");
    const result = await sendEnquiry({ name: form.name, country, phone: form.phone, note: form.message, city: needsCity ? form.city : undefined, website: form.website });
    if (result.ok) {
      setRef(result.ref);
      trackEnquiryConversion();
      trackMetaLead();
    } else {
      setError(result.reason === "phone" ? t("guest.badPhone") : t("enquiry.failed"));
    }
    setBusy(false);
  }

  return (
    <main dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-lg px-4 pb-24 pt-8">
      {ref ? (
        <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
          <h1 className="text-xl font-bold text-slate-900">{t("enquiry.doneTitle")}</h1>
          <p className="mt-2 text-slate-700">{t("enquiry.doneBody")}</p>
          <p className="mt-3 text-sm font-semibold text-slate-600">{t("enquiry.reference")}: <span dir="ltr">{ref}</span></p>
        </div>
      ) : (
        <>
          <h1 className="text-2xl font-bold text-slate-900">{t("enquiry.title")}</h1>
          <p className="mt-1 text-slate-600">{t("enquiry.subtitle")}</p>
          <p className="mt-2 text-sm font-semibold text-red-700">{t("enquiry.emergency")}</p>
          <form onSubmit={submit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="enq-name" className={label}>{t("enquiry.name")}</label>
              <input id="enq-name" autoComplete="name" maxLength={100} value={form.name} onChange={set("name")} className={field} />
            </div>
            <div>
              <label htmlFor="enq-country" className={label}>{t("guest.country")}</label>
              <select id="enq-country" value={country.code} onChange={(e) => { touchedCountry.current = true; setCountry(findCountry(e.target.value) ?? INDIA); }} className={field}>
                {COUNTRIES.map((item) => <option key={item.code} value={item.code}>{item.name} (+{item.dial})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="enq-phone" className={label}>{t("enquiry.phone")}</label>
              <div className="flex gap-2" dir="ltr">
                <span className="flex min-h-[48px] items-center rounded-lg border border-slate-300 bg-slate-50 px-3 text-base text-slate-700">+{country.dial}</span>
                <input id="enq-phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} placeholder={country.code === INDIA.code ? "98XXXXXXXX" : ""} value={form.phone} onChange={set("phone")} className={field} />
              </div>
            </div>
            {country.code === INDIA.code && (
              <div>
                <label htmlFor="enq-city" className={label}>{t("enquiry.city")}</label>
                <input id="enq-city" autoComplete="address-level2" maxLength={80} value={form.city} onChange={set("city")} className={field} />
              </div>
            )}
            <div>
              <label htmlFor="enq-message" className={label}>{t("enquiry.need")}</label>
              <textarea id="enq-message" rows={4} maxLength={1000} placeholder={t("enquiry.needHint")} value={form.message} onChange={set("message")} className={field} />
            </div>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} className="hidden" />
            <label className="flex min-h-[44px] items-start gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{t("enquiry.consent")} <Link href="/privacy" className="font-semibold text-emerald-700 underline">{t("footer.privacyPolicy")}</Link></span>
            </label>
            {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
            <button type="submit" disabled={busy} className="min-h-[48px] w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60">
              {busy ? t("enquiry.sending") : t("enquiry.send")}
            </button>
          </form>
        </>
      )}
    </main>
  );
}
