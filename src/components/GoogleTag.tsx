"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

/** The Google tag for EasyHeals' Google Ads account (conversion and audience measurement). */
export const GOOGLE_TAG_ID = "G-DX58YKSNJZ";

/** The Google Ads account and its "Leads Submission" conversion action. */
export const GOOGLE_ADS_ID = "AW-10806150083";
export const ENQUIRY_CONVERSION = `${GOOGLE_ADS_ID}/2COJCLqb98AZEMOH46Ao`;

/**
 * Counts one lead in Google Ads and in Analytics (where "generate_lead" can be marked as a key event).
 * Sends nothing but the conversion id: no name, phone or health detail.
 */
export function trackEnquiryConversion(): void {
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  gtag?.("event", "conversion", { send_to: ENQUIRY_CONVERSION });
  gtag?.("event", "generate_lead", { send_to: GOOGLE_TAG_ID });
}

/**
 * Paste the "WhatsApp click" conversion label from Google Ads here (the part after the slash in
 * AW-10806150083/XXXX). Until it is set, the click is only sent as a plain "whatsapp_click" event.
 */
export const WHATSAPP_CONVERSION_LABEL = "Cm64CK3E5tUdEMOH46Ao";

/** Counts one WhatsApp chat start. Sends no name, phone or health detail. */
export function trackWhatsAppClick(): void {
  const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
  gtag?.("event", "whatsapp_click");
  if (WHATSAPP_CONVERSION_LABEL) gtag?.("event", "conversion", { send_to: `${GOOGLE_ADS_ID}/${WHATSAPP_CONVERSION_LABEL}` });
}

/** Areas with patient or staff data never load the tag. */
const PRIVATE_AREAS = ["/admin", "/dashboard", "/portal", "/book", "/consent", "/consultation", "/doctor", "/hospital", "/provider-management", "/health", "/emr"];

export const tagAllowedOn = (pathname: string | null) =>
  !pathname || !PRIVATE_AREAS.some((area) => pathname === area || pathname.startsWith(`${area}/`));

export function GoogleTag() {
  const pathname = usePathname();
  if (!tagAllowedOn(pathname)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_TAG_ID}`} strategy="afterInteractive" />
      <Script id="google-tag" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${GOOGLE_TAG_ID}');
gtag('config', '${GOOGLE_ADS_ID}');`}
      </Script>
    </>
  );
}
