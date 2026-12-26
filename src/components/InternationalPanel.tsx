"use client";

import { trackWhatsAppClick } from "@/components/GoogleTag";
import { useTranslations } from "@/i18n/LocaleContext";
import { findCountry } from "@/lib/countries";
import { trackSiteEvent } from "@/lib/analytics-events";
import { isAbroad, useVisitorCountry } from "@/hooks/useVisitorCountry";

/**
 * Shown on doctor and hospital pages to a visitor outside India: what EasyHeals arranges, free, and two
 * one-tap ways to ask (a short form, or WhatsApp). Nothing else changes for visitors in India.
 */
export function InternationalPanel({ onOpen, subject }: { onOpen: () => void; subject?: string }) {
  const { t, setLocale, locale } = useTranslations();
  const { country, whatsapp } = useVisitorCountry();
  if (!isAbroad(country)) return null;
  const name = findCountry(country)?.name;
  const text = `Hello EasyHeals, I am from ${name ?? "abroad"} and would like help${subject ? ` with ${subject}` : ""}.`;

  return (
    <section aria-label={t("intlPanel.title")} className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
      <h2 className="text-base font-bold text-slate-900">{t("intlPanel.title")}</h2>
      <ul className="mt-2 space-y-1 text-sm text-slate-700">
        <li>✓ {t("intlPanel.appointment")}</li>
        <li>✓ {t("intlPanel.visa")}</li>
        <li>✓ {t("intlPanel.cost")}</li>
      </ul>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => { trackSiteEvent("guest_enquiry_open", { button: "panel" }); onOpen(); }}
          className="min-h-[48px] flex-1 rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white"
        >
          {t("intlPanel.cta")}
        </button>
        {whatsapp && (
          <a
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { trackWhatsAppClick(); trackSiteEvent("guest_whatsapp_click", { button: "panel" }); }}
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-lg bg-[#25D366] px-4 py-3 font-semibold text-white"
          >
            {t("guest.whatsapp")}
          </a>
        )}
      </div>
      {country === "BD" && locale !== "bn" && (
        <button type="button" onClick={() => setLocale("bn")} className="mt-2 min-h-[44px] text-sm font-semibold text-emerald-800 underline">বাংলায় দেখুন</button>
      )}
    </section>
  );
}
