"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

/** The Google tag for EasyHeals' Google Ads account (conversion and audience measurement). */
export const GOOGLE_TAG_ID = "G-DX58YKSNJZ";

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
gtag('config', '${GOOGLE_TAG_ID}');`}
      </Script>
    </>
  );
}
