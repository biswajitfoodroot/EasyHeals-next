/** Landing pages: built only from approved specialities and real cities, only with enough providers, network first. */
import { describe, expect, it } from "vitest";

import { MIN_PROVIDERS_FOR_PAGE, buildLandingIndex, citySlug, inBrief, pagesForCity, pagesForSpeciality, slugify, type LandingRows } from "@/lib/landing";
import { buildSpecialityIndex } from "@/lib/network-match";

const index = buildSpecialityIndex(
  [{ id: "s1", type: "specialty", title: "Cardiology" }, { id: "s2", type: "specialty", title: "Orthopaedics" }],
  [],
);
const h = (id: string, city: string, specialties: string[], over: Partial<LandingRows["hospitals"][number]> = {}) => ({ id, name: `Hospital ${id}`, slug: `h-${id}`, city, specialties, rating: 4.5, reviewCount: 10, ...over });
const d = (id: string, city: string | null, specialization: string, over: Partial<LandingRows["doctors"][number]> = {}) => ({ id, name: `Dr ${id}`, slug: `d-${id}`, city, specialization, specialties: [], years: 10, rating: 4, reviewCount: 2, ...over });

const rows: LandingRows = {
  hospitals: [h("a", "Pune", ["Cardiology"]), h("b", "Pune", ["Cardiology"], { rating: 5, reviewCount: 1 }), h("c", "Bangalore", ["Orthopaedics"]), h("e", "Bengaluru", ["Orthopaedics"])],
  doctors: [d("1", "Pune", "Cardiology", { years: 30 }), d("2", "Pune", "Cardiology"), d("3", null, "Cardiology"), d("4", "Bengaluru", "Orthopaedics")],
  networkHospitals: new Set(["b"]),
  networkDoctors: new Set(["2"]),
};

describe("landing pages", () => {
  const landing = buildLandingIndex(rows, index);

  it("makes a page only where there are enough providers, and counts Bangalore and Bengaluru as one city", () => {
    expect(MIN_PROVIDERS_FOR_PAGE).toBe(3);
    expect([...landing.pages.keys()].sort()).toEqual(["cardiology/pune", "orthopaedics/bengaluru"]);
    expect(citySlug("Bangalore")).toBe("bengaluru");
    expect(slugify("Ear, Nose & Throat")).toBe("ear-nose-throat");
    expect(landing.pages.get("orthopaedics/bengaluru")!.hospitalCount).toBe(2);
  });

  it("lists network providers first, and shows a rating only with enough reviews", () => {
    const page = landing.pages.get("cardiology/pune")!;
    expect(page.hospitals[0].id).toBe("b");
    expect(page.hospitals.find((x) => x.id === "b")!.rating).toBeNull(); // 1 review
    expect(page.hospitals.find((x) => x.id === "a")!.rating).toBe(4.5);
    expect(page.doctors.map((x) => x.id)).toEqual(["2", "1"]); // network doctor before the more experienced one
    expect(page.networkCount).toBe(2);
  });

  it("ignores doctors without a city, and builds browse lists from the same pages", () => {
    expect(landing.pages.get("cardiology/pune")!.doctorCount).toBe(2);
    expect(pagesForSpeciality(landing, "cardiology").map((p) => p.city)).toEqual(["Pune"]);
    expect(pagesForCity(landing, "bengaluru").map((p) => p.speciality)).toEqual(["Orthopaedics"]);
  });

  it("states only counts and names taken from the data", () => {
    const brief = inBrief(landing.pages.get("cardiology/pune")!);
    expect(brief).toEqual({ speciality: "Cardiology", city: "Pune", hospitals: 2, doctors: 2, network: 2, topNetwork: ["Hospital b"] });
  });
});
