"use client";

import { useState } from "react";

import { useTranslations } from "@/i18n/LocaleContext";

/**
 * A phone number that appears only after a tap (network routing plan, P0).
 *
 * Used for hospitals and doctors outside the EasyHeals network: their own number is never removed,
 * but the page leads with booking through EasyHeals, and the number is one tap away. The first tap
 * shows the number as a call link; the second tap calls.
 */
export default function RevealPhone({ phone, className, icon = "📞", label }: {
  phone: string;
  className?: string;
  icon?: string;
  /** Text on the button before the number shows; defaults to "Show phone number". */
  label?: string;
}) {
  const { t } = useTranslations();
  const [shown, setShown] = useState(false);

  if (shown) {
    return (
      <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={className} dir="ltr">
        {icon ? `${icon} ` : ""}{phone}
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={() => setShown(true)}>
      {icon ? `${icon} ` : ""}{label ?? t("common.showPhone")}
    </button>
  );
}
