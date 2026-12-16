"use client";

import Link from "next/link";
import { useState } from "react";

import NetworkBenefits from "@/components/common/NetworkBenefits";
import { useTranslations } from "@/i18n/LocaleContext";
import type { MatchReason, NetworkMatchCard } from "@/lib/network-match";

import styles from "./profiles.module.css";

type Kind = "hospitals" | "doctors" | "treatment";

const PAGE = 6;

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/**
 * Network match block (plan item 8): EasyHeals Network providers that fit the page being viewed.
 * One shared block for hospital, doctor and treatment pages; shows nothing when there is no match.
 */
export default function NetworkMatchBlock({ kind, items }: { kind: Kind; items: NetworkMatchCard[] }) {
  const { t } = useTranslations();
  const [shown, setShown] = useState(PAGE);
  if (items.length === 0) return null;

  const title = t(kind === "hospitals" ? "networkMatch.hospitalsTitle" : kind === "doctors" ? "networkMatch.doctorsTitle" : "networkMatch.treatmentTitle");

  const why = (reason: MatchReason): string => {
    switch (reason.kind) {
      case "speciality-city": return fill(t("networkMatch.whySpecialityCity"), { speciality: reason.speciality, city: reason.city });
      case "speciality-near": return fill(t("networkMatch.whyNear"), { speciality: reason.speciality, city: reason.city, km: reason.km });
      case "speciality": return fill(t("networkMatch.whySpeciality"), { speciality: reason.speciality, city: reason.city });
      case "treatment": return fill(t("networkMatch.whyTreatment"), { treatment: reason.treatment, city: reason.city });
    }
  };

  return (
    <section className={styles.matchSection} aria-labelledby={`match-${kind}`}>
      <h3 id={`match-${kind}`} className={styles.matchTitle}>{title}</h3>
      <p className={styles.matchSubtitle}>{t("networkMatch.subtitle")}</p>
      <ul className={styles.matchGrid}>
        {items.slice(0, shown).map((item) => (
          <li key={`${item.kind}-${item.id}`} className={styles.matchCard}>
            <span className={styles.matchBadge}>✦ {t("networkMatch.badgeNetwork")}</span>
            <Link href={item.url} className={styles.matchName}>{item.name}</Link>
            <p className={styles.matchMeta}>
              {[item.kind === "doctor" ? item.speciality : null, item.city].filter(Boolean).join(" · ")}
            </p>
            {item.hospitalName && <p className={styles.matchMeta}>{fill(t("networkMatch.atHospital"), { hospital: item.hospitalName })}</p>}
            <p className={styles.matchMeta}>
              {[
                item.yearsOfExperience ? fill(t("networkMatch.years"), { n: item.yearsOfExperience }) : null,
                item.rating ? `★ ${item.rating.toFixed(1)} (${fill(t("networkMatch.reviews"), { n: item.reviewCount })})` : null,
              ].filter(Boolean).join(" · ")}
            </p>
            {item.languages.length > 0 && <p className={styles.matchMeta}>{fill(t("networkMatch.speaks"), { languages: item.languages.join(", ") })}</p>}
            {item.procedures.length > 0 && (
              <ul className={styles.matchChips}>
                {item.procedures.map((procedure) => <li key={procedure}>{procedure}</li>)}
              </ul>
            )}
            <p className={styles.matchWhy}>{why(item.reason)}</p>
            <NetworkBenefits show={[item.kind === "doctor" ? "booking" : "hospitalization"]} />
            <Link href={`${item.url}?book=1`} rel="nofollow" className={styles.matchBook}>{t("networkMatch.book")}</Link>
          </li>
        ))}
      </ul>
      {items.length > shown && (
        <button type="button" className={styles.matchMore} onClick={() => setShown((n) => n + PAGE)}>
          {fill(t("common.showMore"), { n: items.length - shown })}
        </button>
      )}
    </section>
  );
}
