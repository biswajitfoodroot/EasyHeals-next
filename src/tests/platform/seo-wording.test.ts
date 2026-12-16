import { describe, expect, it } from "vitest";

import { legacyDoctorName } from "@/lib/legacy-links";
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

  it("says EasyHeals Network for network hospitals and doctors, within the length limits", () => {
    const h = buildHospitalSeo({ name: "Manipal Hospital, Mukundapur", city: "Kolkata", state: "West Bengal", specialties: ["Cardiology"], isNetwork: true });
    expect(h.title).toContain("EasyHeals Network");
    expect(h.title.length).toBeLessThanOrEqual(60);
    expect(h.description).toContain("EasyHeals Network hospital");
    expect(h.description.length).toBeLessThanOrEqual(155);
    const d = buildDoctorSeo({ fullName: "Tushar Raut", specialization: "Orthopaedic", city: "Mumbai", isNetwork: true });
    expect(d.description).toContain("EasyHeals Network");
    expect(d.description.length).toBeLessThanOrEqual(155);
  });

  it("matches old doctor addresses to a plain lower-case name", () => {
    expect(legacyDoctorName("Dr Abhishek Bhargav")).toBe("abhishek bhargav");
    expect(legacyDoctorName("Drashti Shah")).toBe("drashti shah");
  });
});
