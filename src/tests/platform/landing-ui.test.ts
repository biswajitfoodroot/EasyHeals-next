/** Landing and browse pages: rendered in every language, network first, no raw keys or leftover placeholders. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => createElement("a", { href, ...rest }, children) }));

import { CityBrowseView, LandingPageView, SpecialityBrowseView } from "@/components/landing/LandingViews";
import { LocaleProvider } from "@/i18n/LocaleContext";
import { dictionaries, LOCALES } from "@/i18n/translations";
import type { LandingPage } from "@/lib/landing";

const codes = LOCALES.map((l) => l.code);
const inLocale = (code: string, child: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(LocaleProvider, { initialLocale: code as never }, child));

const provider = (id: string, network: boolean, kind: "hospital" | "doctor" = "hospital") => ({ kind, id, name: `Name ${id}`, slug: id, url: `/${kind}s/${id}`, city: "Pune", years: kind === "doctor" ? 12 : null, rating: 4.5, reviewCount: 9, network });
const page: LandingPage = {
  speciality: "Cardiology", specialitySlug: "cardiology", city: "Pune", citySlug: "pune",
  hospitals: [provider("h1", true), provider("h2", false)], doctors: [provider("d1", true, "doctor")], hospitalCount: 2, doctorCount: 1, networkCount: 2,
};

describe("landing pages", () => {
  it("has its text in all 10 languages with the same placeholders as English", () => {
    const ph = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const english = dictionaries.en.landing!;
    for (const code of codes) {
      const section = (dictionaries as Record<string, { landing?: Record<string, string> }>)[code].landing;
      expect(section, code).toBeDefined();
      for (const [key, value] of Object.entries(english)) {
        expect(section![key], `${code}.${key}`).toBeTruthy();
        expect(ph(section![key]), `${code}.${key}`).toEqual(ph(value));
      }
    }
  });

  it("renders in every language with the facts filled in, a breadcrumb, and no raw keys", () => {
    for (const code of codes) {
      const html = inLocale(code, createElement(LandingPageView, { page, otherCities: [{ ...page, city: "Mumbai", citySlug: "mumbai" }], otherSpecialities: [{ ...page, speciality: "Orthopaedics", specialitySlug: "orthopaedics" }] }));
      expect(html, code).toContain("Cardiology");
      expect(html, code).toContain('aria-label="Breadcrumb"');
      expect(html, code).toContain("/specialities/cardiology/mumbai");
      expect(html, code).not.toMatch(/landing\.|networkMatch\./);
      expect(html, code).not.toMatch(/\{\w+\}/);
    }
  });

  it("marks network providers and offers booking through EasyHeals only for them", () => {
    const html = inLocale("en", createElement(LandingPageView, { page, otherCities: [], otherSpecialities: [] }));
    expect(html.match(/✦ EasyHeals Network/g)!.length).toBe(2);
    expect(html).toContain("/hospitals/h1?book=1");
    expect(html).not.toContain("/hospitals/h2?book=1");
    expect(html).toContain("2 hospitals and 1 doctors");
  });

  it("renders the browse pages with provider counts", () => {
    const specialities = inLocale("en", createElement(SpecialityBrowseView, { title: null, pages: [{ label: "Cardiology", slug: "cardiology", count: 7 }] }));
    expect(specialities).toContain("/specialities/cardiology");
    expect(specialities).toContain("7 providers");
    const cities = inLocale("en", createElement(CityBrowseView, { title: "Pune", citySlugValue: "pune", items: [{ label: "Cardiology", href: "/specialities/cardiology/pune", count: 3 }] }));
    expect(cities).toContain("/specialities/cardiology/pune");
  });
});
