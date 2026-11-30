"use client";

import Link from "next/link";
import { useState } from "react";

import { RegistrationModal } from "@/components/registration/RegistrationModal";
import { useTranslations } from "@/i18n/LocaleContext";

import styles from "./register.module.css";

export default function RegisterPageClient() {
  const [open, setOpen] = useState(false);
  const { t } = useTranslations();

  return (
    <main className={styles.page}>
      <section className={styles.content}>
        {/* Kicker */}
        <span className={styles.kicker}>Free Tier · Always Available</span>

        {/* Heading */}
        <div>
          <h1 className={styles.title}>{t("registration.title")}</h1>
          <p className={styles.subtitle}>{t("registration.subtitle")}</p>
        </div>

        {/* Steps */}
        <div className={styles.steps}>
          {[
            { step: "1", label: t("registration.step1Label") },
            { step: "2", label: t("registration.step2Label") },
            { step: "3", label: t("registration.step3Label") },
          ].map(({ step, label }) => (
            <div key={step} className={styles.step}>
              <span className={styles.stepNumber}>{step}</span>
              <span className={styles.stepLabel}>{label}</span>
            </div>
          ))}
        </div>

        {/* Perks */}
        <ul className={styles.perks}>
          {[
            "Basic hospital profile — free forever",
            "Up to 5 affiliated doctor slots",
            "Map-ready with Google directions",
            "AI-enriched from public data",
            "Zero admin steps — instant approval",
          ].map((item) => (
            <li key={item} className={styles.perk}>
              {item}
            </li>
          ))}
        </ul>

        {/* CTA */}
        <div className={styles.actions}>
          <button type="button" onClick={() => setOpen(true)} className={styles.primaryButton}>
            {t("registration.title")} →
          </button>
          <Link href="/hospitals" className={styles.secondaryButton}>
            Browse Hospitals
          </Link>
        </div>

        <p className={styles.signIn}>
          Already registered? <Link href="/portal/login">Sign in to your portal →</Link>
        </p>
      </section>

      <RegistrationModal isOpen={open} onClose={() => setOpen(false)} />
    </main>
  );
}
