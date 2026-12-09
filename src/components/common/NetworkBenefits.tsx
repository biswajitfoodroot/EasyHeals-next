"use client";

import { useTranslations } from "@/i18n/LocaleContext";

export type NetworkBenefit = "booking" | "hospitalization" | "prices" | "options";

const KEYS: Record<NetworkBenefit, { key: "benefitBooking" | "benefitHospital" | "benefitPrices" | "benefitOptions"; icon: string }> = {
  booking: { key: "benefitBooking", icon: "📅" },
  hospitalization: { key: "benefitHospital", icon: "🏥" },
  prices: { key: "benefitPrices", icon: "💰" },
  options: { key: "benefitOptions", icon: "🔀" },
};

/**
 * The EasyHeals network benefits as small chips (plan item 6). One shared part so the wording is
 * the same everywhere: pass the benefits to show, or none for all four.
 */
export default function NetworkBenefits({ show, className }: { show?: NetworkBenefit[]; className?: string }) {
  const { t } = useTranslations();
  const benefits = show ?? (["booking", "hospitalization", "prices", "options"] as NetworkBenefit[]);
  return (
    <ul className={className ?? "ehBenefits"}>
      {benefits.map((benefit) => (
        <li key={benefit} className="ehBenefit">
          <span aria-hidden="true">{KEYS[benefit].icon}</span> {t(`networkMatch.${KEYS[benefit].key}`)}
        </li>
      ))}
    </ul>
  );
}
