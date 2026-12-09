import { describe, it, expect } from "vitest";
import { specialitiesFromText, spokenLanguage, SPECIALITY_TERMS } from "@/lib/search-synonyms";

describe("search synonyms", () => {
  it("matches whole Latin words only", () => {
    expect(specialitiesFromText("heart")).not.toContain("ent");
    expect(specialitiesFromText("")).toEqual([]);
  });
  it("finds a speciality from a non-Latin word", () => {
    const hindi = specialitiesFromText("स्त्री रोग");
    expect(hindi).toContain("gynaecology");
  });
  it("has the Tamil women's-health term in Tamil script only", () => {
    expect(SPECIALITY_TERMS.gynaecology).toContain("பெண்கள் நல");
    expect(specialitiesFromText("பெண்கள் நலம்")).toContain("gynaecology");
  });
  it("rejects unknown spoken languages", () => {
    expect(spokenLanguage("klingon")).toBeNull();
    expect(spokenLanguage(null)).toBeNull();
  });
});
