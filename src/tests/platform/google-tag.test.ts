import { describe, it, expect } from "vitest";
import { GOOGLE_TAG_ID, tagAllowedOn } from "@/components/GoogleTag";

describe("Google tag", () => {
  it("uses the Ads account tag", () => expect(GOOGLE_TAG_ID).toBe("G-DX58YKSNJZ"));
  it("loads on public pages", () => {
    for (const path of ["/", "/medicaltourism", "/medicaltourism?x", "/hospitals/apollo", "/specialities/cardiology/pune"]) expect(tagAllowedOn(path)).toBe(true);
  });
  it("never loads on staff or patient-account areas", () => {
    for (const path of ["/admin", "/admin/demand", "/dashboard/documents", "/portal/login", "/book/abc"]) expect(tagAllowedOn(path)).toBe(false);
  });
});

import { ENQUIRY_CONVERSION, trackEnquiryConversion } from "@/components/GoogleTag";
import { vi } from "vitest";

describe("enquiry conversion", () => {
  it("sends only the conversion id", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag });
    trackEnquiryConversion();
    expect(gtag).toHaveBeenCalledWith("event", "conversion", { send_to: ENQUIRY_CONVERSION });
    expect(ENQUIRY_CONVERSION).toBe("AW-10806150083/2COJCLqb98AZEMOH46Ao");
    vi.unstubAllGlobals();
  });
  it("does nothing when the tag has not loaded", () => {
    vi.stubGlobal("window", {});
    expect(() => trackEnquiryConversion()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
