/**
 * What an enquiry says about itself beyond the patient's details: what they need, which doctor or
 * page they were on, and which ad brought them. It never holds anything personal.
 * Shared by the India enquiry route and the international (Medical Tourism) route.
 */
import { z } from "zod";

export const ENQUIRY_NEEDS = ["appointment", "visa_letter", "cost_estimate", "report_review"] as const;
export type EnquiryNeed = (typeof ENQUIRY_NEEDS)[number];

/** Wording for coordinators in the CRM (they work in English). */
export const NEED_LABEL: Record<EnquiryNeed, string> = {
  appointment: "Appointment",
  visa_letter: "Visa invitation letter (free)",
  cost_estimate: "Cost estimate",
  report_review: "Report review / second opinion",
};

const text = (max: number) => z.string().trim().max(max).optional().transform((value) => value || undefined);

export const enquiryContextSchema = z.object({
  need: z.enum(ENQUIRY_NEEDS).optional(),
  doctorName: text(120),
  hospitalId: text(64),
  /** the page the enquiry was made on, e.g. /doctors/dr-x */
  pagePath: text(200),
  /** two-letter country of the number's country code */
  country: text(2),
  utmSource: text(80),
  utmMedium: text(80),
  utmCampaign: text(120),
  utmContent: text(120),
  gclid: text(200),
  fbclid: text(200),
  landingPath: text(200),
  referrerHost: text(120),
});

export type EnquiryContext = z.output<typeof enquiryContextSchema>;

/** Keys written to the CRM lead's source block, in the order they should read. */
export function contextToSource(context: EnquiryContext | null | undefined): Record<string, string> {
  if (!context) return {};
  const pairs: Array<[string, string | undefined]> = [
    ["need", context.need],
    ["utm_source", context.utmSource],
    ["utm_medium", context.utmMedium],
    ["utm_campaign", context.utmCampaign],
    ["utm_content", context.utmContent],
    ["gclid", context.gclid],
    ["fbclid", context.fbclid],
    ["landing_path", context.landingPath],
    ["page_path", context.pagePath],
    ["referrer", context.referrerHost],
    ["visitor_country", context.country],
  ];
  return Object.fromEntries(pairs.filter((pair): pair is [string, string] => Boolean(pair[1])));
}

/** One readable line for the event log; read back with {@link parseContextLine}. */
export function contextToLine(context: EnquiryContext): string {
  const clean = (value: string) => value.replace(/[;=]/g, ",");
  const pairs: Array<[string, string | undefined]> = [
    ["need", context.need], ["doctor", context.doctorName], ["page", context.pagePath], ["country", context.country],
    ["utm_source", context.utmSource], ["utm_medium", context.utmMedium], ["utm_campaign", context.utmCampaign],
    ["utm_content", context.utmContent], ["gclid", context.gclid], ["fbclid", context.fbclid],
    ["landing", context.landingPath], ["referrer", context.referrerHost],
  ];
  return pairs.filter((pair): pair is [string, string] => Boolean(pair[1])).map(([key, value]) => `${key}=${clean(value)}`).join("; ");
}

export function parseContextLine(line: string | null | undefined): EnquiryContext {
  const map = new Map((line ?? "").split("; ").map((part) => {
    const at = part.indexOf("=");
    return [part.slice(0, at), part.slice(at + 1)] as const;
  }));
  const need = map.get("need");
  return {
    need: (ENQUIRY_NEEDS as readonly string[]).includes(need ?? "") ? (need as EnquiryNeed) : undefined,
    hospitalId: undefined, doctorName: map.get("doctor"), pagePath: map.get("page"), country: map.get("country"),
    utmSource: map.get("utm_source"), utmMedium: map.get("utm_medium"), utmCampaign: map.get("utm_campaign"),
    utmContent: map.get("utm_content"), gclid: map.get("gclid"), fbclid: map.get("fbclid"),
    landingPath: map.get("landing"), referrerHost: map.get("referrer"),
  };
}
