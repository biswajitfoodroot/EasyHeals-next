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

  it("adds nothing for a network hospital", () => {
    const lead = buildDomesticLead({ ...base, notInNetwork: false, suggestions: [] }, null, null, "new");
    expect(lead.notes).not.toContain("not in network");
  });
});
