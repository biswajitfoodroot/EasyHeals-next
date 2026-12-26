"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { trackEnquiryConversion, trackWhatsAppClick } from "@/components/GoogleTag";
import { trackMetaLead } from "@/components/MetaPixel";
import { useTranslations } from "@/i18n/LocaleContext";
import { COUNTRIES, findCountry, INDIA } from "@/lib/countries";
import { trackSiteEvent } from "@/lib/analytics-events";
import { ENQUIRY_NEEDS, type EnquiryNeed } from "@/lib/enquiry-context";
import { sendEnquiry } from "@/lib/enquiry-client";
import { VisaLetterForm } from "@/components/VisaLetterForm";

const field = "w-full min-h-[48px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:ring-2 focus:ring-emerald-600";
const label = "mb-1 block text-sm font-semibold text-slate-700";

const NEED_KEY: Record<EnquiryNeed, string> = {
  appointment: "guest.needAppointment",
  visa_letter: "guest.needVisa",
  cost_estimate: "guest.needCost",
  report_review: "guest.needReport",
};

type Props = {
  doctorName?: string;
  hospitalId?: string;
  hospitalName?: string;
  onClose: () => void;
};

/**
 * Enquiry for a visitor who is not signed in: no account, no code. Works from any country.
 * Used on doctor and hospital pages in place of "Login to book".
 */
export function GuestEnquiry({ doctorName, hospitalId, hospitalName, onClose }: Props) {
  const { t, locale } = useTranslations();
  const [country, setCountry] = useState(INDIA);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [need, setNeed] = useState<EnquiryNeed>("appointment");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ ref: string; whatsapp: string } | null>(null);
  const touchedCountry = useRef(false);

  useEffect(() => {
    trackSiteEvent("guest_enquiry_open");
    // start from the visitor's own country, unless they have already chosen one
    fetch("/api/geo", { cache: "no-store" })
      .then((response) => response.json())
      .then((json: { country?: string | null }) => {
        const found = findCountry(json.country);
        if (found && !touchedCountry.current) setCountry(found);
      })
      .catch(() => undefined);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2 || !consent) return setError(t("guest.incomplete"));
    setBusy(true);
    setError("");
    const result = await sendEnquiry({ name, country, phone, need, doctorName, hospitalId, hospitalName, date, note, website });
    setBusy(false);
    if (!result.ok) return setError(result.reason === "phone" ? t("guest.badPhone") : t("enquiry.failed"));
    trackEnquiryConversion();
    trackMetaLead();
    trackSiteEvent("guest_enquiry_submit");
    setDone({ ref: result.ref, whatsapp: result.whatsapp });
  }

  if (done) {
    const text = `Hello EasyHeals, I just sent an enquiry (ref ${done.ref}).`;
    return (
      <div role="status" className="space-y-3 py-2 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700" aria-hidden="true">✓</div>
        <h3 className="text-lg font-bold text-slate-900">{t("enquiry.doneTitle")}</h3>
        <p className="text-sm text-slate-700">{t("guest.doneBody")}</p>
        {need === "visa_letter" && <p className="text-sm font-semibold text-emerald-800">{t("guest.visaNote")}</p>}
        <p className="text-sm font-semibold text-slate-600">{t("enquiry.reference")}: <span dir="ltr">{done.ref}</span></p>
        {done.whatsapp && (
          <a
            href={`https://wa.me/${done.whatsapp}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { trackWhatsAppClick(); trackSiteEvent("guest_whatsapp_click"); }}
            className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#25D366] px-4 py-3 font-semibold text-white"
          >
            {t("guest.whatsapp")}
          </a>
        )}
        <button type="button" onClick={onClose} className="min-h-[44px] w-full text-sm text-slate-500">{t("common.close")}</button>
      </div>
    );
  }

  const needChips = (
      <fieldset>
        <legend className={label}>{t("guest.need")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {ENQUIRY_NEEDS.map((value) => (
            <label key={value} className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 px-3 py-2 text-sm ${need === value ? "border-emerald-600 bg-emerald-50 font-semibold" : "border-slate-200"}`}>
              <input type="radio" name="guest-need" checked={need === value} onChange={() => setNeed(value)} className="h-4 w-4" />
              {t(NEED_KEY[value])}
            </label>
          ))}
        </div>
      </fieldset>
  );

  // a visa letter needs passport details and documents: the full visa letter form takes over below the choices
  if (need === "visa_letter") {
    return (
      <div className="space-y-4">
        {needChips}
        <VisaLetterForm doctorName={doctorName} hospitalId={hospitalId} hospitalName={hospitalName} onClose={onClose} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-4">
      <p className="text-sm text-slate-600">{t("guest.intro")}</p>

      {needChips}

      <div>
        <label htmlFor="guest-name" className={label}>{t("guest.name")}</label>
        <input id="guest-name" autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={field} />
      </div>

      <div>
        <label htmlFor="guest-country" className={label}>{t("guest.country")}</label>
        <select
          id="guest-country"
          value={country.code}
          onChange={(e) => { touchedCountry.current = true; setCountry(findCountry(e.target.value) ?? INDIA); }}
          className={field}
        >
          {COUNTRIES.map((item) => <option key={item.code} value={item.code}>{item.name} (+{item.dial})</option>)}
        </select>
      </div>

      <div>
        <label htmlFor="guest-phone" className={label}>{t("guest.phone")}</label>
        <div className="flex gap-2" dir="ltr">
          <span className="flex min-h-[48px] items-center rounded-lg border border-slate-300 bg-slate-50 px-3 text-base text-slate-700">+{country.dial}</span>
          <input id="guest-phone" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
        </div>
      </div>

      <details className="rounded-lg border border-slate-200 px-3">
        <summary className="min-h-[44px] cursor-pointer py-3 text-sm font-semibold text-emerald-800">{t("guest.note")}</summary>
        <div className="space-y-3 pb-3">
          <div>
            <label htmlFor="guest-date" className={label}>{t("guest.date")}</label>
            <input id="guest-date" type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className={field} />
          </div>
          <textarea id="guest-note" aria-label={t("guest.note")} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </div>
      </details>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />

      <label className="flex min-h-[44px] items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
        <span>{t("enquiry.consent")} <Link href="/privacy" className="font-semibold text-emerald-700 underline">{t("footer.privacyPolicy")}</Link></span>
      </label>

      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}

      <button type="submit" disabled={busy} className="min-h-[48px] w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60">
        {busy ? t("enquiry.sending") : t("enquiry.send")}
      </button>
      <button type="button" onClick={onClose} className="min-h-[44px] w-full text-sm text-slate-500">{t("common.cancel")}</button>
    </form>
  );
}
