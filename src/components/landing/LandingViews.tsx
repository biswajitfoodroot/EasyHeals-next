"use client";

/**
 * Speciality-by-city landing page and the browse pages (plan items 16-18).
 * Network providers are listed first and marked; all text comes from the landing.* and networkMatch.* strings.
 */
import Link from "next/link";

import { useTranslations } from "@/i18n/LocaleContext";
import type { LandingPage, LandingProvider } from "@/lib/landing";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));

type Crumb = { label: string; href?: string };

function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-slate-500 mb-4">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((item, i) => (
          <li key={item.label} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true">/</span>}
            {item.href ? <Link href={item.href} className="hover:underline">{item.label}</Link> : <span aria-current="page">{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function ProviderCard({ provider }: { provider: LandingProvider }) {
  const { t } = useTranslations();
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <Link href={provider.url} className="font-semibold text-slate-800 hover:underline">{provider.name}</Link>
        {provider.network && (
          <span className="shrink-0 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5">
            {"✦"} {t("networkMatch.badgeNetwork")}
          </span>
        )}
      </div>
      <p className="text-sm text-slate-500">
        {[provider.years ? fill(t("networkMatch.years"), { n: provider.years }) : null, provider.rating ? `★ ${provider.rating.toFixed(1)} (${fill(t("networkMatch.reviews"), { n: provider.reviewCount })})` : null].filter(Boolean).join(" · ")}
      </p>
      <div className="flex flex-wrap gap-2 mt-1">
        <Link href={provider.url} className="inline-flex items-center min-h-11 px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700">{t("landing.view")}</Link>
        {provider.network && (
          <Link href={`${provider.url}?book=1`} rel="nofollow" className="inline-flex items-center min-h-11 px-4 rounded-xl text-sm font-semibold text-white" style={{ background: "#1B8A4A" }}>{t("networkMatch.book")}</Link>
        )}
      </div>
    </li>
  );
}

function LinkList({ items }: { items: { href: string; label: string; note?: string }[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className="flex items-center justify-between gap-3 min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-slate-800 hover:bg-slate-50">
            <span>{item.label}</span>
            {item.note && <span className="text-xs text-slate-500">{item.note}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const faqValues = (page: LandingPage) => ({ speciality: page.speciality, city: page.city, hospitals: page.hospitalCount, doctors: page.doctorCount, network: page.networkCount });

export function LandingPageView({ page, otherCities, otherSpecialities, keywords }: { page: LandingPage; otherCities: LandingPage[]; otherSpecialities: LandingPage[]; keywords?: { heading: string[]; related: string[] } }) {
  const { t } = useTranslations();
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Breadcrumbs items={[
        { label: t("landing.home"), href: "/" },
        { label: t("landing.specialities"), href: "/specialities" },
        { label: page.speciality, href: `/specialities/${page.specialitySlug}` },
        { label: page.city },
      ]} />
      <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-4">{page.speciality} {"·"} {page.city}</h1>

      {keywords && keywords.heading.length > 0 && <p className="text-slate-600 -mt-2 mb-4">{keywords.heading.join(" · ")}</p>}

      <section aria-labelledby="in-brief" className="rounded-2xl bg-emerald-50 border border-emerald-100 p-4 mb-8">
        <h2 id="in-brief" className="font-semibold text-emerald-900 mb-1">{t("landing.inBrief")}</h2>
        <p className="text-slate-700">{fill(t("landing.brief"), { speciality: page.speciality, city: page.city, hospitals: page.hospitalCount, doctors: page.doctorCount, network: page.networkCount })}</p>
      </section>

      {page.hospitals.length > 0 && (
        <section className="mb-8">
          <h2 className="text-xl font-semibold text-slate-900 mb-3">{t("landing.hospitals")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">{page.hospitals.map((p) => <ProviderCard key={p.id} provider={p} />)}</ul>
        </section>
      )}
      {page.doctors.length > 0 && (
        <section className="mb-8">
          <h2 className="text-xl font-semibold text-slate-900 mb-3">{t("landing.doctors")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">{page.doctors.map((p) => <ProviderCard key={p.id} provider={p} />)}</ul>
        </section>
      )}

      {keywords && keywords.related.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-slate-900 mb-3">{t("landing.related")}</h2>
          <ul className="flex flex-wrap gap-2">{keywords.related.map((phrase) => <li key={phrase} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700">{phrase}</li>)}</ul>
        </section>
      )}

      <section aria-labelledby="faq" className="mb-8">
        <h2 id="faq" className="text-xl font-semibold text-slate-900 mb-3">{t("landing.faqTitle")}</h2>
        <div className="space-y-2">
          {([1, 2, 3] as const).map((n) => (
            <details key={n} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <summary className="cursor-pointer min-h-11 flex items-center font-medium text-slate-900">{fill(t(`landing.faqQ${n}`), faqValues(page))}</summary>
              <p className="mt-2 text-slate-700">{fill(t(`landing.faqA${n}`), faqValues(page))}</p>
            </details>
          ))}
        </div>
      </section>

      {otherCities.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-slate-900 mb-3">{fill(t("landing.otherCities"), { speciality: page.speciality })}</h2>
          <LinkList items={otherCities.map((p) => ({ href: `/specialities/${p.specialitySlug}/${p.citySlug}`, label: p.city }))} />
        </section>
      )}
      {otherSpecialities.length > 0 && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold text-slate-900 mb-3">{fill(t("landing.otherSpecialities"), { city: page.city })}</h2>
          <LinkList items={otherSpecialities.map((p) => ({ href: `/specialities/${p.specialitySlug}/${p.citySlug}`, label: p.speciality }))} />
        </section>
      )}
    </main>
  );
}

export function SpecialityBrowseView({ title, pages, specialitySlug }: { title: string | null; pages: { label: string; slug: string; count: number }[]; specialitySlug?: string }) {
  const { t } = useTranslations();
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Breadcrumbs items={specialitySlug
        ? [{ label: t("landing.home"), href: "/" }, { label: t("landing.specialities"), href: "/specialities" }, { label: title ?? "" }]
        : [{ label: t("landing.home"), href: "/" }, { label: t("landing.specialities") }]} />
      <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">{title ?? t("landing.specialities")}</h1>
      <p className="text-slate-600 mb-6">{t("landing.specialitiesIntro")}</p>
      <LinkList items={pages.map((p) => ({ href: specialitySlug ? `/specialities/${specialitySlug}/${p.slug}` : `/specialities/${p.slug}`, label: p.label, note: fill(t("landing.providers"), { n: p.count }) }))} />
    </main>
  );
}

export function CityBrowseView({ title, items, citySlugValue }: { title: string | null; items: { label: string; href: string; count: number }[]; citySlugValue?: string }) {
  const { t } = useTranslations();
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Breadcrumbs items={citySlugValue
        ? [{ label: t("landing.home"), href: "/" }, { label: t("landing.cities"), href: "/cities" }, { label: title ?? "" }]
        : [{ label: t("landing.home"), href: "/" }, { label: t("landing.cities") }]} />
      <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">{title ?? t("landing.cities")}</h1>
      <p className="text-slate-600 mb-6">{t("landing.citiesIntro")}</p>
      <LinkList items={items.map((p) => ({ href: p.href, label: p.label, note: fill(t("landing.providers"), { n: p.count }) }))} />
    </main>
  );
}
