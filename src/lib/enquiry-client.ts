/**
 * Sends an enquiry from the browser, whatever the visitor's country. No sign-in.
 *
 *  - A number from India goes to the India enquiry route.
 *  - A number from any other country goes to the Medical Tourism enquiry route.
 * Both end up as a lead in the CRM that carries the country, the need, the page and the ad click ids.
 */
import { clickContext, readAttribution } from "@/lib/attribution";
import { composePhone, INDIA, type Country } from "@/lib/countries";
import { NEED_LABEL, type EnquiryNeed } from "@/lib/enquiry-context";
import { indianMobile } from "@/lib/indian-mobile";
import type { VisaDetailsInput, VisaFileKind } from "@/lib/medical-tourism/visa-request";

/** The six countries that have their own page and name in the Medical Tourism content. */
const LISTED: Record<string, string> = { BD: "bangladesh", NG: "nigeria", KE: "kenya", IQ: "iraq", OM: "oman", GB: "united-kingdom" };

export type EnquiryRequest = {
  name: string;
  country: Country;
  /** as typed by the visitor, without the country code unless they added it */
  phone: string;
  /** left out by the general enquiry page, where the patient describes the need in their own words */
  need?: EnquiryNeed;
  doctorName?: string;
  hospitalId?: string;
  hospitalName?: string;
  city?: string;
  /** preferred date, "YYYY-MM-DD" */
  date?: string;
  note?: string;
  /** the hidden box that people never see */
  website?: string;
  /** a request for the free visa letter: passport details and the ids of files already uploaded (international numbers only) */
  visa?: VisaDetailsInput;
  fileIds?: string[];
};

export type EnquiryResult =
  | { ok: true; ref: string; whatsapp: string }
  | { ok: false; reason: "phone" | "rate" | "failed" };

/** The line coordinators read first: what is needed, for whom, then anything the patient wrote. */
export function enquiryMessage(request: EnquiryRequest): string {
  const where = [request.doctorName ? `Dr. ${request.doctorName.replace(/^Dr\.?\s*/i, "")}` : "", request.hospitalName ?? ""].filter(Boolean).join(" at ");
  return [request.need ? NEED_LABEL[request.need] : "", where, request.date ? `Preferred date ${request.date}` : "", request.note?.trim() ?? ""].filter(Boolean).join(" · ").slice(0, 1000);
}

export async function sendEnquiry(request: EnquiryRequest): Promise<EnquiryResult> {
  const international = request.country.code !== INDIA.code;
  const phone = international ? composePhone(request.country, request.phone) : indianMobile(request.phone);
  if (!phone) return { ok: false, reason: "phone" };

  const attribution = readAttribution();
  const context = {
    need: request.need,
    doctorName: request.doctorName,
    hospitalId: request.hospitalId,
    pagePath: window.location.pathname,
    country: request.country.code,
    utmSource: attribution.utmSource,
    utmMedium: attribution.utmMedium,
    utmCampaign: attribution.utmCampaign,
    utmContent: attribution.utmContent,
    ...clickContext(attribution),
    referrerHost: attribution.referrerHost,
  };
  // only the phone number is required: anything left blank gets a plain placeholder so the lead is never refused
  const message = enquiryMessage(request) || "Call back requested";
  const common = { name: request.name.trim() || "Website visitor", message, consent: true, website: request.website ?? "", context };
  const body = international
    ? {
        ...common,
        phone,
        country: LISTED[request.country.code] ?? request.country.code,
        treatment: "not-sure",
        channel: "whatsapp",
        unverified: true,
        language: "en",
        hospitalId: request.hospitalId,
        ...(request.visa ? { visa: request.visa, fileIds: request.fileIds ?? [] } : {}),
        utmSource: attribution.utmSource,
        utmMedium: attribution.utmMedium,
        utmCampaign: attribution.utmCampaign,
        utmContent: attribution.utmContent,
        landingPath: attribution.landingPath,
        referrerHost: attribution.referrerHost,
      }
    : { ...common, phone, ...(request.city ? { city: request.city } : {}) };

  try {
    const response = await fetch(international ? "/api/public/medicaltourism/enquiry" : "/api/public/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.status === 429) return { ok: false, reason: "rate" };
    const json = (await response.json().catch(() => null)) as { data?: { ref?: string; whatsapp?: string } } | null;
    const ref = json?.data?.ref;
    if (!response.ok || !ref) return { ok: false, reason: "failed" };
    return { ok: true, ref, whatsapp: json?.data?.whatsapp ?? "" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Uploads one passport copy or report for a number, before the enquiry is sent. The enquiry then claims the file by id.
 * Returns the file's id, or null when it could not be stored.
 */
export async function uploadEnquiryFile(file: File, phone: string, kind: VisaFileKind): Promise<string | null> {
  const body = new FormData();
  body.append("file", file);
  body.append("phone", phone);
  body.append("purpose", "visa");
  if (kind === "passport") body.append("kind", "passport");
  try {
    const response = await fetch("/api/public/medicaltourism/upload", { method: "POST", body, cache: "no-store" });
    const json = (await response.json().catch(() => null)) as { data?: { id?: string } } | null;
    return response.ok && json?.data?.id ? json.data.id : null;
  } catch {
    return null;
  }
}
