import { describe, expect, it, vi } from "vitest";

import { META_PIXEL_ID, pixelAllowedOn, trackMetaLead } from "@/components/MetaPixel";

describe("Meta pixel", () => {
  it("uses the EasyHeals pixel", () => expect(META_PIXEL_ID).toBe("737104720717482"));
  it("loads on the pages ads point to", () => {
    for (const path of ["/", "/medicaltourism", "/medicaltourism/bn", "/enquiry"]) expect(pixelAllowedOn(path)).toBe(true);
  });
  it("never loads where the address or page says something about a person's health or account", () => {
    for (const path of ["/hospitals/tata-memorial-hospital-mumbai", "/treatments/chemotherapy", "/doctors/x", "/ask", "/dashboard", "/admin", "/book/abc", "/enquiry-old", null]) {
      expect(pixelAllowedOn(path)).toBe(false);
    }
  });
  it("sends a lead with no details", () => {
    const fbq = vi.fn();
    vi.stubGlobal("window", { fbq });
    trackMetaLead();
    expect(fbq.mock.calls).toEqual([["track", "Lead"]]);
    vi.unstubAllGlobals();
  });
  it("does nothing when the pixel has not loaded", () => {
    vi.stubGlobal("window", {});
    expect(() => trackMetaLead()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
