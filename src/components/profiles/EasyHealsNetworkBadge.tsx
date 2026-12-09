"use client";

/**
 * EasyHealsNetworkBadge
 * Shown on public hospital/doctor profile pages when the provider has
 * an accepted provider_agreements row (network partner).
 *
 * One label for every tier, "EasyHeals Network" (plan item 7); the tier only changes the colour.
 * The full-size badge lists the four network benefits (plan item 6).
 */
import NetworkBenefits from "@/components/common/NetworkBenefits";
import { useTranslations } from "@/i18n/LocaleContext";

type Props = {
  tierCode?: string | null;
  compact?: boolean;
};

const TIER_STYLES: Record<string, { color: string; icon: string }> = {
  premium: { color: "#7C3AED", icon: "⭐" },
  partner: { color: "#1B8A4A", icon: "✅" },
  basic:   { color: "#0369A1", icon: "🤝" },
};

export default function EasyHealsNetworkBadge({ tierCode, compact = false }: Props) {
  const { t } = useTranslations();
  const tier = TIER_STYLES[tierCode ?? "partner"] ?? TIER_STYLES.partner;
  const label = t("networkMatch.badgeNetwork");

  if (compact) {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold text-white shadow-sm"
        style={{ background: tier.color }}
      >
        <span className="text-[11px]" aria-hidden="true">{tier.icon}</span>
        {label}
      </span>
    );
  }

  return (
    <div
      className="rounded-2xl px-4 py-3 border space-y-2"
      style={{ background: `${tier.color}0D`, borderColor: `${tier.color}33` }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0 shadow-sm"
          style={{ background: tier.color }}
          aria-hidden="true"
        >
          E
        </div>
        <p className="text-xs font-bold" style={{ color: tier.color }}>
          {tier.icon} {label}
        </p>
      </div>
      <NetworkBenefits />
    </div>
  );
}
