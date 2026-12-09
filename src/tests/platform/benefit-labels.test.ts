import { describe, it, expect, vi } from "vitest";

import { sanitizeBenefitLabels } from "@/lib/benefit-label-rules";

describe("benefit label overrides", () => {
  it("keeps short plain text for known languages and benefits", () => {
    expect(sanitizeBenefitLabels({ hi: { benefitBooking: "  अपॉइंटमेंट   बुक  " } })).toEqual({ hi: { benefitBooking: "अपॉइंटमेंट बुक" } });
  });
  it("drops unknown languages, unknown keys, links, markup and long text", () => {
    const out = sanitizeBenefitLabels({
      xx: { benefitBooking: "x" },
      en: { benefitBooking: "<b>Book</b>", benefitPrices: "see https://x.com", benefitHospital: "a".repeat(61), nope: "y", benefitOptions: "Other options" },
    });
    expect(out).toEqual({ en: { benefitOptions: "Other options" } });
  });
  it("ignores non-objects", () => {
    expect(sanitizeBenefitLabels(null)).toEqual({});
    expect(sanitizeBenefitLabels("x")).toEqual({});
  });
});
