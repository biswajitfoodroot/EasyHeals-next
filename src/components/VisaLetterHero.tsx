"use client";

import { useTranslations } from "@/i18n/LocaleContext";

/** Green band above the visa letter form: what it is, that it is free, and how fast. */
export function VisaLetterHero() {
  const { t } = useTranslations();
  return (
    <section className="bg-gradient-to-br from-[#136836] to-[#1B8A4A] px-4 pb-14 pt-10 text-white">
      <div className="mx-auto max-w-lg">
        <p className="inline-block rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">{t("guest.visaNote")}</p>
        <h1 className="mt-3 font-display text-3xl font-bold leading-tight">{t("vil.title")}</h1>
        <p className="mt-2 text-base text-white/90">{t("vil.intro")}</p>
      </div>
    </section>
  );
}
