"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useTranslations } from "@/i18n/LocaleContext";
import { trackSiteEvent } from "@/lib/analytics-events";

/** Shown for any address that does not exist: a way forward instead of a dead end. */
export default function NotFound() {
  const { t } = useTranslations();
  const pathname = usePathname();

  // count this visit in our own 404 log (address without query, referring host, no personal data)
  useEffect(() => {
    trackSiteEvent("page_not_found");
    try {
      const body = JSON.stringify({ path: pathname, referrer: document.referrer });
      if (!navigator.sendBeacon?.("/api/public/not-found", new Blob([body], { type: "application/json" }))) {
        void fetch("/api/public/not-found", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true });
      }
    } catch {
      // logging must never break the page
    }
  }, [pathname]);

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
      {/* a lost visitor is still a possible patient: offer the two ways to ask without signing in */}
      <div className="flex w-full flex-wrap justify-center gap-3 border-t border-slate-200 pt-5">
        <Link href="/enquiry" className="inline-flex min-h-12 items-center justify-center rounded-lg bg-emerald-700 px-5 font-semibold text-white">{t("enquiry.link")}</Link>
        <Link href="/visa-letter" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-emerald-700 px-5 font-semibold text-emerald-800">{t("offers.visaTitle")}</Link>
      </div>
    </section>
  );
}
