/** Domestic or international visitor (register B4, B5). */
import { describe, expect, it } from "vitest";

import { audienceCookie, readAudience, shouldShowInternationalHint } from "@/lib/audience";

describe("pointing visitors outside India to Medical Tourism", () => {
  const base = { country: "KE", pathname: "/", audience: null } as const;

  it("shows for a visitor outside India on a public page", () => {
    expect(shouldShowInternationalHint(base)).toBe(true);
    expect(shouldShowInternationalHint({ ...base, country: "ng", pathname: "/hospitals" })).toBe(true);
    // doctor and hospital pages have their own panel instead
    expect(shouldShowInternationalHint({ ...base, pathname: "/hospitals/apollo" })).toBe(false);
    expect(shouldShowInternationalHint({ ...base, pathname: "/doctors/dr-x" })).toBe(false);
  });

  it("never shows to a visitor in India, or when the country is not known", () => {
    for (const country of ["IN", "in", null, undefined, "", "XXX", "1"]) {
      expect(shouldShowInternationalHint({ ...base, country })).toBe(false);
    }
  });

  it("stays quiet once the visitor has chosen, either way", () => {
    expect(shouldShowInternationalHint({ ...base, audience: "domestic" })).toBe(false);
    expect(shouldShowInternationalHint({ ...base, audience: "international" })).toBe(false);
  });

  it("stays off the medical tourism site, sign-in and staff pages", () => {
    for (const pathname of ["/medicaltourism", "/medicaltourism/fr", "/admin", "/admin/patients", "/dashboard", "/login", "/portal/x", "/provider-management", "/api/geo"]) {
      expect(shouldShowInternationalHint({ ...base, pathname })).toBe(false);
    }
    // a page that only starts with the same letters is a normal page
    expect(shouldShowInternationalHint({ ...base, pathname: "/medicaltourismguide" })).toBe(true);
  });
});

describe("remembering the choice", () => {
  it("reads it from the cookie header", () => {
    expect(readAudience("a=1; eh_audience=domestic; b=2")).toBe("domestic");
    expect(readAudience("eh_audience=international")).toBe("international");
  });

  it("ignores missing or unknown values", () => {
    expect(readAudience("")).toBeNull();
    expect(readAudience(null)).toBeNull();
    expect(readAudience("eh_audience=martian")).toBeNull();
    expect(readAudience("not_eh_audience=domestic")).toBeNull();
  });

  it("writes a one-year cookie that reads back", () => {
    const text = audienceCookie("domestic");
    expect(text).toContain("max-age=31536000");
    expect(readAudience(text.split(";")[0])).toBe("domestic");
  });
});
