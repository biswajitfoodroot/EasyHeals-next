import { describe, expect, it } from "vitest";

import { articleLinks, availableArticles, findArticle } from "@/lib/medical-tourism/articles";
import { getMtContent } from "@/lib/medical-tourism/content";
import { MT_PAGES_EN } from "@/lib/medical-tourism/content/pages-en";
import { MT_LANGUAGES } from "@/lib/medical-tourism/languages";
import { MT_COUNTRY_IDS, MT_NEED_IDS, MT_RESTRICTED_TREATMENTS, MT_TREATMENT_IDS } from "@/lib/medical-tourism/options";
import { articleJsonLd, serializeJsonLd } from "@/lib/medical-tourism/structured-data";

const content = getMtContent("en");
const words = (text: string) => text.trim().split(/\s+/).length;
const everyText = (page: (typeof MT_PAGES_EN)[number]) => JSON.stringify(page);

describe("page content", () => {
  it("covers six countries, six treatments and the guides with unique addresses", () => {
    const kinds = (kind: string) => MT_PAGES_EN.filter((page) => page.kind === kind);
    expect(kinds("country")).toHaveLength(6);
    expect(kinds("treatment")).toHaveLength(6);
    expect(kinds("guide").map((page) => page.slug)).toEqual(["how-it-works", "visa-guide", "cost-guide", "payment-safety", "trust", "faq"]);
    const slugs = MT_PAGES_EN.map((page) => page.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.filter((slug) => MT_LANGUAGES.some((language) => language.code === slug))).toEqual([]);
  });

  it.each(MT_PAGES_EN.map((page) => [page.slug, page] as const))("%s opens with a 40–60 word answer and has a title and description", (_slug, page) => {
    expect(words(page.answer)).toBeGreaterThanOrEqual(40);
    expect(words(page.answer)).toBeLessThanOrEqual(60);
    expect(page.title.length).toBeGreaterThan(10);
    expect(page.description.length).toBeLessThanOrEqual(170);
  });

  it("makes no cure or success promises and quotes no prices", () => {
    for (const page of MT_PAGES_EN) {
      expect(everyText(page)).not.toMatch(/success rate|guaranteed cure|100%|₹|\$\d/i);
    }
  });

  it("states hospital responsibility on transplant and fertility pages", () => {
    for (const page of MT_PAGES_EN.filter((p) => MT_RESTRICTED_TREATMENTS.includes(p.treatmentId ?? ""))) {
      expect(page.answer).toMatch(/hospital .*responsible|responsible .*clearances/i);
      expect(page.answer).toMatch(/no price range/i);
    }
  });
});

describe("review gate", () => {
  it("keeps every unapproved page closed to the public", () => {
    expect(availableArticles("en", false)).toEqual(MT_PAGES_EN.filter((page) => page.review !== null));
    expect(findArticle("en", "kenya", false)).toBeUndefined();
    expect(articleLinks("en", false)).toEqual({});
  });

  it("opens pages in design review mode", () => {
    expect(findArticle("en", "kenya", true)?.countryId).toBe("kenya");
    expect(articleLinks("sw", true).trust).toBe("/medicaltourism/sw/trust");
  });
});

describe("fixed choices match the page content", () => {
  it("uses the same ids in the forms and the server", () => {
    expect([...content.countries.map((c) => c.id), "other"]).toEqual([...MT_COUNTRY_IDS]);
    expect([...content.treatments.items.map((t) => t.id), "other", "not-sure"]).toEqual([...MT_TREATMENT_IDS]);
    expect(content.services.items.map((s) => s.id)).toEqual([...MT_NEED_IDS]);
  });
});

describe("structured data", () => {
  it("claims no review until one is recorded, and cannot break out of its script tag", () => {
    const page = { ...MT_PAGES_EN[0], title: "</script><b>" };
    const data = articleJsonLd(page, { page: "p", hub: "h", home: "o" }, { home: "Home", hub: "Medical Tourism" });
    const output = serializeJsonLd(data);
    expect(output).not.toContain("</script>");
    expect(output).not.toContain("reviewedBy");
    expect(data.map((item) => item["@type"])).toEqual(["BreadcrumbList", "MedicalWebPage", "FAQPage"]);
  });
});
