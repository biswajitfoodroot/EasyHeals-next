import { describe, expect, it } from "vitest";

import { composePhone, findCountry, INDIA } from "@/lib/countries";
import { contextToLine, contextToSource, parseContextLine } from "@/lib/enquiry-context";
import { parseAttribution, hasCampaign } from "@/lib/attribution";
import { visaFields } from "@/lib/medical-tourism/server/crm-delivery";
import { crmDocType, visaDetailsSchema } from "@/lib/medical-tourism/visa-request";

describe("country phone numbers", () => {
  const bd = findCountry("bd")!;
  it("builds an international number from a local one", () => {
    expect(composePhone(bd, "01712 345678")).toBe("+8801712345678");
    expect(composePhone(bd, "1712345678")).toBe("+8801712345678");
  });
  it("accepts a number already typed with the country code", () => {
    expect(composePhone(bd, "+880 1712-345678")).toBe("+8801712345678");
    expect(composePhone(bd, "008801712345678")).toBe("+8801712345678");
  });
  it("rejects numbers that cannot be real", () => {
    expect(composePhone(bd, "12")).toBeNull();
    expect(composePhone(bd, "")).toBeNull();
  });
  it("knows India and unknown codes", () => {
    expect(findCountry("IN")).toEqual(INDIA);
    expect(findCountry("ZZ")).toBeUndefined();
  });
});

describe("enquiry context", () => {
  it("survives the event-log line", () => {
    const line = contextToLine({ need: "visa_letter", doctorName: "A; B=C", gclid: "abc123", utmSource: "google" } as never);
    const back = parseContextLine(line);
    expect(back.need).toBe("visa_letter");
    expect(back.gclid).toBe("abc123");
    expect(back.doctorName).toBe("A, B,C");
  });
  it("writes only what is known to the CRM source block", () => {
    expect(contextToSource({ need: "appointment", gclid: "g1", pagePath: "/doctors/x" } as never)).toEqual({ need: "appointment", gclid: "g1", page_path: "/doctors/x" });
    expect(contextToSource(null)).toEqual({});
  });
});

describe("ad click ids", () => {
  it("are read from the address and count as a campaign", () => {
    const found = parseAttribution("?gclid=XYZ&fbclid=", "", "easyheals.com", "/doctors/x");
    expect(found.gclid).toBe("XYZ");
    expect(found.fbclid).toBeUndefined();
    expect(found.utmSource).toBe("google");
    expect(hasCampaign({ gclid: "XYZ" })).toBe(true);
  });
});

describe("visa letter request", () => {
  const visa = visaDetailsSchema.parse({
    patient: { givenName: "Rahim", surname: "Uddin", passportNo: "A1234567", dateOfBirth: "1980-05-01", gender: "male" },
    attendants: [{ givenName: "Salma", passportNo: "B7654321", relationship: "spouse" }],
    hospitalName: "Apollo",
    travelDate: "2027-01-10",
  });
  it("fills the CRM's visa fields", () => {
    const fields = visaFields(visa, { name: "Rahim Uddin", phone: "+8801712345678", email: null }, "Bangladesh") as Record<string, unknown>;
    expect(fields.passportNumber).toBe("A1234567");
    expect(fields.numberOfAttendants).toBe(1);
    expect(fields.estimatedTravelDate).toBe("2027-01-10");
    const data = fields.visaLetterData as { patient: Record<string, string>; attendants: Record<string, string>[] };
    expect(data.patient.passportNo).toBe("A1234567");
    expect(data.patient.nationality).toBe("Bangladesh");
    expect(data.attendants[0]).toMatchObject({ givenName: "Salma", passportNo: "B7654321", relationship: "spouse" });
  });
  it("accepts a request with only a name, so no lead is lost", () => {
    expect(visaDetailsSchema.safeParse({ patient: { givenName: "Rahim" } }).success).toBe(true);
    expect(visaFields(null, { name: "x", phone: "+1", email: null }, undefined)).toEqual({});
  });
  it("sends passport files to the CRM as passports", () => {
    expect(crmDocType("passport-scan.pdf")).toBe("passport");
    expect(crmDocType("mri.pdf")).toBe("prescription");
  });
});
