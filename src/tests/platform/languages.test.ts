/** One list of languages (register D1): the two language files must agree with it. */
import { describe, expect, it } from "vitest";

import { LOCALES } from "@/i18n/translations";
import { LANGUAGE_AUDIENCES, siteLocaleCookie } from "@/lib/languages";
import { MT_LANGUAGES } from "@/lib/medical-tourism/languages";

const entries = Object.entries(LANGUAGE_AUDIENCES) as [string, { domestic: boolean; international: boolean; first: boolean }][];

describe("language list", () => {
  it("every language of the site's screens is marked domestic, and no other", () => {
    expect(LOCALES.map((l) => l.code).sort()).toEqual(entries.filter(([, v]) => v.domestic).map(([code]) => code).sort());
  });

  it("every language offered on Medical Tourism is marked international, and no other", () => {
    expect(MT_LANGUAGES.map((l) => l.code).sort()).toEqual(entries.filter(([, v]) => v.international).map(([code]) => code).sort());
  });

  it("the eight agreed first languages (Q5) are all there, besides English", () => {
    const first = entries.filter(([, v]) => v.first).map(([code]) => code).filter((code) => code !== "en").sort();
    expect(first).toEqual(["ar", "bn", "fr", "ha", "hi", "si", "sw", "ta"]);
    for (const code of first) expect(MT_LANGUAGES.some((l) => l.code === code)).toBe(true);
  });

  it("only English and Bengali are published until a native speaker reviews the others", () => {
    expect(MT_LANGUAGES.filter((l) => l.published).map((l) => l.code)).toEqual(["en", "bn"]);
  });
});

describe("one language choice across the site", () => {
  it("a language the site has screens for sets the site-wide cookie", () => {
    expect(siteLocaleCookie("hi")).toMatch(/^easyheals_locale=hi; path=\//);
    expect(siteLocaleCookie("ar")).toContain("easyheals_locale=ar");
  });

  it("a language the site does not have yet leaves the site's own choice alone", () => {
    for (const code of ["fr", "sw", "ha", "so", "am", "zz"]) expect(siteLocaleCookie(code)).toBeNull();
  });
});
