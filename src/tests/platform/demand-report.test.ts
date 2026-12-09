/** Demand report (plan item 20): ranks where pages or partners would meet the most searches. */
import { describe, expect, it } from "vitest";

import { buildDemandReport, demandCsv } from "@/lib/demand-report";
import { buildLandingIndex } from "@/lib/landing";
import { buildSpecialityIndex } from "@/lib/network-match";

const specialities = buildSpecialityIndex([{ id: "s1", type: "specialty", title: "Cardiology" }, { id: "s2", type: "specialty", title: "Orthopaedics" }], []);
const hospital = (id: string, city: string, spec: string) => ({ id, name: `H ${id}`, slug: id, city, specialties: [spec], rating: 0, reviewCount: 0 });
const landing = buildLandingIndex(
  {
    hospitals: [hospital("a", "Pune", "Cardiology"), hospital("b", "Pune", "Cardiology"), hospital("c", "Pune", "Cardiology"), hospital("d", "Kolkata", "Orthopaedics"), hospital("e", "Kolkata", "Orthopaedics"), hospital("f", "Kolkata", "Orthopaedics")],
    doctors: [],
    networkHospitals: new Set(["a"]),
    networkDoctors: new Set(),
  },
  specialities,
);

describe("demand report", () => {
  const rows = buildDemandReport(
    [{ key: "cardiology", city: "Pune", count: 40 }, { key: "ortho", city: "Kolkata", count: 25 }, { key: "neurology", city: "Nagpur", count: 60 }, { key: "dermatology", city: "Pune", count: 5 }],
    [{ key: "cardiology", city: "Pune", count: 30 }],
    landing,
  );

  it("puts the biggest unmet demand first and labels each pair honestly", () => {
    expect(rows.map((r) => `${r.speciality}/${r.city}:${r.status}`)).toEqual([
      "neurology/Nagpur:gap",
      "dermatology/Pune:gap",
      "Orthopaedics/Kolkata:no-network",
      "Cardiology/Pune:covered",
    ]);
  });

  it("shows the change from the month before, and how many network providers are behind a page", () => {
    const cardiology = rows.find((r) => r.speciality === "Cardiology")!;
    expect(cardiology).toMatchObject({ searches: 40, previous: 30, change: 10, hasPage: true, networkProviders: 1 });
  });

  it("exports counts only, quoted for a spreadsheet", () => {
    const csv = demandCsv(rows);
    expect(csv.split("\n")[0]).toContain("Searches (30 days)");
    expect(csv).toContain('"Cardiology","Pune",40,30,10,"yes",1,"covered"');
  });
});
