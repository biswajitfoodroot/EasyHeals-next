import { existsSync } from "node:fs";
import { join } from "node:path";

import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { getMtContent } from "@/lib/medical-tourism/content";
import { findMtLanguage, isMtPath, MT_LANGUAGES, mtLanguageFromPath, mtPath } from "@/lib/medical-tourism/languages";
import { guidePhotos, heroPhotos } from "@/lib/medical-tourism/photos";
import { proxy } from "@/proxy";

const request = (path: string, headers?: Record<string, string>) =>
  new NextRequest(new URL(path, "https://www.easyheals.com"), { headers });

/** Next.js lists the request headers a proxy overrides under this prefix. */
const forwarded = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

describe("medical tourism addresses", () => {
  it("builds one address per language", () => {
    expect(mtPath("en")).toBe("/medicaltourism");
    expect(mtPath("sw")).toBe("/medicaltourism/sw");
  });

  it("matches only the module's own addresses", () => {
    expect(isMtPath("/medicaltourism")).toBe(true);
    expect(isMtPath("/medicaltourism/ar")).toBe(true);
    expect(isMtPath("/medicaltourism-old")).toBe(false);
    expect(isMtPath("/hospitals")).toBe(false);
  });

  it("reads the language from the address and falls back to English", () => {
    expect(mtLanguageFromPath("/medicaltourism/ar").dir).toBe("rtl");
    expect(mtLanguageFromPath("/medicaltourism/kenya").code).toBe("en");
    expect(findMtLanguage("xx")).toBeUndefined();
  });

  it("publishes only English and Bengali; other translations are not approved", () => {
    expect(MT_LANGUAGES.filter((l) => l.published).map((l) => l.code)).toEqual(["en", "bn"]);
  });
});

describe("proxy", () => {
  it.each(["/MedicalTourism", "/Medicaltourism", "/MEDICALTOURISM/FR"])("redirects %s to lowercase", (path) => {
    const response = proxy(request(`${path}?utm_source=test`));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`https://www.easyheals.com${path.toLowerCase()}?utm_source=test`);
  });

  it("does not redirect the correct address", () => {
    expect(proxy(request("/medicaltourism")).headers.get("location")).toBeNull();
  });

  it("passes the page language to the page frame", () => {
    expect(forwarded(proxy(request("/medicaltourism/ar")), "x-mt-lang")).toBe("ar");
    expect(forwarded(proxy(request("/medicaltourism")), "x-mt-lang")).toBe("en");
  });

  it("ignores a language header sent by the browser on other pages", () => {
    const response = proxy(request("/hospitals", { "x-mt-lang": "ar" }));
    expect(forwarded(response, "x-mt-lang")).toBeNull();
  });

  it("leaves other sections' rules unchanged", () => {
    expect(proxy(request("/admin")).headers.get("location")).toContain("/admin/login");
    expect(proxy(request("/dashboard")).headers.get("location")).toContain("/login");
    expect(proxy(request("/hospitals")).headers.get("x-frame-options")).toBe("DENY");
  });
});

describe("content", () => {
  it("has a country guide for every country and unique treatment ids", () => {
    const content = getMtContent("en");
    expect(Object.keys(content.travel.points)).toEqual(content.countries.map((country) => country.id));
    const ids = content.treatments.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("pictures", () => {
  const ids = (photos: { id: string }[]) => photos.map((photo) => photo.id);

  it("starts with the selected country and stays within its region", () => {
    expect(ids(heroPhotos("kenya", "en"))).toEqual(["kenya", "nigeria"]);
    expect(ids(heroPhotos("oman", "fr"))).toEqual(["oman", "iraq"]);
    expect(ids(guidePhotos("bangladesh"))).toEqual(["bangladeshTravel", "bangladesh"]);
    expect(ids(guidePhotos("united-kingdom"))).toEqual(["unitedKingdom"]);
  });

  it("uses the language's region when no country is selected", () => {
    expect(ids(heroPhotos("", "sw"))).toEqual(["nigeria", "kenya"]);
    expect(ids(heroPhotos("other", "ar"))).toEqual(["iraq", "oman"]);
  });

  it("rotates through every country in English, led by the design's picture", () => {
    expect(ids(heroPhotos("", "en"))).toEqual(["bangladesh", "nigeria", "iraq", "kenya", "oman", "unitedKingdom"]);
  });

  it("has a file and a description for every picture", () => {
    const alt = getMtContent("en").photos.alt;
    for (const country of getMtContent("en").countries) {
      for (const photo of guidePhotos(country.id)) {
        expect(existsSync(join(process.cwd(), "public", photo.src))).toBe(true);
        expect(alt[photo.id]).toBeTruthy();
      }
    }
  });
});
