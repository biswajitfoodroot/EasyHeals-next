import { describe, expect, it } from "vitest";

import { buildDoctorSeo, buildHospitalSeo } from "@/lib/seo";

describe("doctor and hospital search wording", () => {
  it("puts name, specialty, hospital, city and the booking call in a doctor title", () => {
    const { title, description } = buildDoctorSeo({
      fullName: "Nihar Ranjan Biswal", specialization: "Neurosurgeon", hospitalName: "Apollo", city: "Bhubaneswar", state: "Odisha",
    });
    expect(title).toContain("Dr. Nihar Ranjan Biswal");
    expect(title).toContain("Bhubaneswar");
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description).toMatch(/appointment or send an enquiry/);
    expect(description.length).toBeLessThanOrEqual(155);
  });

  it("never doubles the Dr. prefix and shortens long titles safely", () => {
    const { title } = buildDoctorSeo({ fullName: "Dr. Tushar Raut", specialization: "Orthopaedic and Joint Replacement Surgeon", hospitalName: "A Very Long Hospital Name Pvt Ltd", city: "Mumbai" });
    expect(title.startsWith("Dr. Tushar Raut")).toBe(true);
    expect(title).not.toMatch(/Dr\. Dr\./);
    expect(title.length).toBeLessThanOrEqual(60);
  });

  it("writes a hospital title and description with the place and the enquiry call", () => {
    const { title, description } = buildHospitalSeo({ name: "Shakti Hospital", city: "Cuttack", state: "Odisha", specialties: ["Cardiology", "Neurology"] });
    expect(title).toContain("Shakti Hospital");
    expect(title).toContain("Cuttack");
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description).toContain("Cuttack, Odisha");
    expect(description).toMatch(/enquiry/);
    expect(description.length).toBeLessThanOrEqual(155);
  });
});
