"use client";

import Link from "next/link";

import { useTranslations } from "@/i18n/LocaleContext";

/** Shown for any address that does not exist: a way forward instead of a dead end. */
export default function NotFound() {
  const { t } = useTranslations();

  const links = [
    { href: "/hospitals", label: t("nav.hospitals") },
    { href: "/doctors", label: t("nav.doctors") },
    { href: "/treatments", label: t("nav.treatments") },
    { href: "/ask", label: t("notFound.ask") },
  ];

  return (
    <section className="mx-auto flex max-w-xl flex-col items-center gap-5 px-4 py-16 text-center">
      <p className="text-5xl font-bold text-[#1B8A4A]" aria-hidden="true">404</p>
      <h1 className="text-2xl font-semibold text-slate-900">{t("notFound.title")}</h1>
      <p className="text-slate-600">{t("notFound.intro")}</p>
      <div className="flex w-full flex-wrap justify-center gap-3">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#1B8A4A] px-5 text-sm font-medium text-[#1B8A4A] hover:bg-[#1B8A4A]/10"
          >
            {link.label}
          </Link>
        ))}
      </div>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#1B8A4A] px-6 text-sm font-medium text-white hover:opacity-90"
      >
        {t("notFound.home")}
      </Link>
    </section>
  );
}
