"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "@/i18n/LocaleContext";

export type NetworkBenefit = "booking" | "hospitalization" | "prices" | "options";

const KEYS: Record<NetworkBenefit, { key: "benefitBooking" | "benefitHospital" | "benefitPrices" | "benefitOptions"; icon: string }> = {
  booking: { key: "benefitBooking", icon: "📅" },
  hospitalization: { key: "benefitHospital", icon: "🏥" },
  prices: { key: "benefitPrices", icon: "💰" },
  options: { key: "benefitOptions", icon: "🔀" },
};

// Wording overrides set by the owner in admin (plan item 33); fetched once per page load, empty means "use the translation".
let overrides: Promise<Record<string, Record<string, string>>> | null = null;
const loadOverrides = () =>
  (overrides ??= fetch("/api/public/benefit-labels")
    .then((r) => (r.ok ? r.json() : { labels: {} }))
    .then((j) => (j && typeof j.labels === "object" && j.labels ? j.labels : {}))
    .catch(() => ({})));

/**
 * The EasyHeals network benefits as small chips (plan item 6). One shared part so the wording is
 * the same everywhere: pass the benefits to show, or none for all four.
 */
export default function NetworkBenefits({ show, className }: { show?: NetworkBenefit[]; className?: string }) {
  const { t, locale } = useTranslations();
  const [custom, setCustom] = useState<Record<string, Record<string, string>>>({});
  useEffect(() => { let live = true; loadOverrides().then((labels) => { if (live) setCustom(labels); }); return () => { live = false; }; }, []);
  const benefits = show ?? (["booking", "hospitalization", "prices", "options"] as NetworkBenefit[]);
  return (
    <ul className={className ?? "ehBenefits"}>
      {benefits.map((benefit) => (
        <li key={benefit} className="ehBenefit">
          <span aria-hidden="true">{KEYS[benefit].icon}</span> {custom[locale]?.[KEYS[benefit].key] ?? t(`networkMatch.${KEYS[benefit].key}`)}
        </li>
      ))}
    </ul>
  );
}
