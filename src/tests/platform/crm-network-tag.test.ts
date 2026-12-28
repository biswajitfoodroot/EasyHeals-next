/** A request for a hospital outside the network reaches the CRM tagged, with network hospitals to offer. */
import { describe, expect, it } from "vitest";

import { buildDomesticLead, type RequestDetails } from "@/lib/crm/domestic-delivery";

const base: RequestDetails = {
  ref: "APT-1", kind: "appointment", name: "Asha", phone: "+919800000000", city: "Pune", hospitalId: "h1", crmHospitalId: null,
  hospitalName: "Rest Hospital", hospitalCity: "Pune", doctorName: null, appointmentType: null, scheduledAt: null, note: null, appointmentId: "a1", documents: [],
};

describe("CRM lead tag for hospitals outside the network", () => {
  it("says what was asked for and what to offer, near the start of the remark", () => {
    const lead = buildDomesticLead({ ...base, notInNetwork: true, suggestions: ["Aster CMI (Bengaluru)", "Sparsh (Bengaluru)"] }, null, null, "new");
    expect(lead.notes).toContain("Asked for Rest Hospital (not in network): offer Aster CMI (Bengaluru); Sparsh (Bengaluru)");
    expect(lead.notes.indexOf("Asked for")).toBeLessThan(lead.notes.indexOf("Hospital:"));
  });

  it("lists network doctors to offer, only when the hospital is outside the network", () => {
    const doctors = ["Dr Rao (Cardiology, 15 yrs, Apollo, Bhubaneswar)"];
    const out = buildDomesticLead({ ...base, notInNetwork: true, suggestions: [], doctorSuggestions: doctors }, null, null, "new");
    expect(out.notes).toContain("Offer doctors: Dr Rao (Cardiology, 15 yrs, Apollo, Bhubaneswar)");
    const inside = buildDomesticLead({ ...base, notInNetwork: false, doctorSuggestions: doctors }, null, null, "new");
    expect(inside.notes).not.toContain("Offer doctors");
  });

  it("says so when no network hospital is near", () => {
    const lead = buildDomesticLead({ ...base, notInNetwork: true, suggestions: [] }, null, null, "new");
    expect(lead.notes).toContain("Asked for Rest Hospital (not in network): no network hospital within 300 km");
  });

  it("adds nothing for a network hospital", () => {
    const lead = buildDomesticLead({ ...base, notInNetwork: false, suggestions: [] }, null, null, "new");
    expect(lead.notes).not.toContain("not in network");
  });
});
