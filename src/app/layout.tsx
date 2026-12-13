import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";

import { LocaleProvider } from "@/i18n/LocaleContext";
import { ToastProvider } from "@/components/toast/ToastContext";
import { OfflineBanner } from "@/components/OfflineBanner";
import type { Locale } from "@/i18n/translations";
import { SiteNav } from "@/components/SiteNav";
import { SiteFooter } from "@/components/common/SiteFooter";
import { MSG91HelloChat } from "@/components/MSG91HelloChat";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { InternationalHint } from "@/components/InternationalHint";
import { MetaPixel } from "@/components/MetaPixel";
import { AttributionCapture } from "@/components/AttributionCapture";
import { GoogleTag } from "@/components/GoogleTag";
import { findMtLanguage } from "@/lib/medical-tourism/languages";
import { SITE_URL } from "@/lib/site-url";
import "./globals.css";

// Fonts are hosted in src/fonts (see the README there), not fetched from Google. Fetching them at
// build time kept failing production builds. The CSS variable names are unchanged.

const bricolage = localFont({
  variable: "--font-bricolage",
  src: [{ path: "../fonts/bricolage-grotesque-latin-wght-normal.woff2", weight: "200 800", style: "normal" }],
  display: "swap",
});

const dmSans = localFont({
  variable: "--font-dmsans",
  src: [{ path: "../fonts/dm-sans-latin-wght-normal.woff2", weight: "100 1000", style: "normal" }],
  display: "swap",
});

const dmSerif = localFont({
  variable: "--font-serif",
  src: [{ path: "../fonts/dm-serif-display-latin-400-normal.woff2", weight: "400", style: "normal" }],
  display: "swap",
});

// Latin and Devanagari (Hindi and Marathi) are two files, each only used for its own characters.
// globals.css joins them back into the single --font-noto stack the pages already use.
const notoSans = localFont({
  variable: "--font-noto-latin",
  src: [{ path: "../fonts/noto-sans-latin-wght-normal.woff2", weight: "100 900", style: "normal" }],
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
  display: "swap",
});

const notoDevanagari = localFont({
  variable: "--font-noto-deva",
  src: [{ path: "../fonts/noto-sans-devanagari-wght-normal.woff2", weight: "100 900", style: "normal" }],
  declarations: [{ prop: "unicode-range", value: "U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF,U+11B00-11B09" }],
  display: "swap",
});

// Script-specific Noto fonts — display:"optional" so they only apply when already
// cached; avoids layout shift for the majority of users whose locale is en/hi/mr.

const notoBengali = localFont({
  variable: "--font-noto-bn",
  src: [{ path: "../fonts/noto-sans-bengali-bengali-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

const notoTamil = localFont({
  variable: "--font-noto-ta",
  src: [{ path: "../fonts/noto-sans-tamil-tamil-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

const notoMalayalam = localFont({
  variable: "--font-noto-ml",
  src: [{ path: "../fonts/noto-sans-malayalam-malayalam-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

const notoKannada = localFont({
  variable: "--font-noto-kn",
  src: [{ path: "../fonts/noto-sans-kannada-kannada-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

const notoTelugu = localFont({
  variable: "--font-noto-te",
  src: [{ path: "../fonts/noto-sans-telugu-telugu-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

// Arabic script support (also covers Urdu, Persian)
const notoArabic = localFont({
  variable: "--font-noto-ar",
  src: [{ path: "../fonts/noto-sans-arabic-arabic-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

// Sinhala script support
const notoSinhala = localFont({
  variable: "--font-noto-si",
  src: [{ path: "../fonts/noto-sans-sinhala-sinhala-wght-normal.woff2", weight: "100 900", style: "normal" }],
  display: "optional",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "EasyHeals — AI Healthcare Discovery Platform",
    template: "%s | EasyHeals",
  },
  description:
    "EasyHeals is India's AI-powered healthcare discovery platform. Find verified hospitals, specialist doctors, treatments, lab tests and book appointments. Multilingual search in Hindi, Tamil, Marathi, Bengali. Supported by IIM Lucknow, IIT Mandi & IIHMR.",
  keywords: [
    "hospital near me",
    "doctor appointment India",
    "healthcare platform",
    "AI health search",
    "EasyHeals",
    "find doctor",
    "best hospital",
    "lab test booking",
    "treatment cost",
    "multilingual healthcare",
    "appointment management",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "EasyHeals — AI Healthcare Discovery",
    description: "Find hospitals, doctors, treatments across 50+ cities in India. AI-powered multilingual search. Free for patients.",
    url: SITE_URL,
    siteName: "EasyHeals",
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "EasyHeals — AI Healthcare Discovery",
    description: "Find the right hospitals, doctors & treatments across India with AI-powered search.",
  },
  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
    shortcut: "/favicon.png",
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
  },
};

const VALID_LOCALES = new Set<Locale>(["en", "hi", "mr", "ta", "bn", "ml", "kn", "te", "ar", "si"]);

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const rawLocale = cookieStore.get("easyheals_locale")?.value ?? "en";
  const initialLocale: Locale = VALID_LOCALES.has(rawLocale as Locale) ? (rawLocale as Locale) : "en";

  // Set by proxy.ts for medical tourism pages only; undefined everywhere else.
  const mtLanguage = findMtLanguage((await headers()).get("x-mt-lang"));

  return (
    <html lang={mtLanguage?.code ?? initialLocale} dir={mtLanguage?.dir}>
      <body className={`${bricolage.variable} ${dmSans.variable} ${dmSerif.variable} ${notoSans.variable} ${notoDevanagari.variable} ${notoBengali.variable} ${notoTamil.variable} ${notoMalayalam.variable} ${notoKannada.variable} ${notoTelugu.variable} ${notoArabic.variable} ${notoSinhala.variable}`}>
        <LocaleProvider initialLocale={initialLocale}>
          <ToastProvider>
            <OfflineBanner />
            <SiteNav />
            <div className="pb-[64px] md:pb-0" style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
              <main style={{ flex: 1 }}>{children}</main>
              <SiteFooter />
            </div>
            <MobileBottomNav />
            <InternationalHint />
            <MSG91HelloChat />
            <GoogleTag />
            <MetaPixel />
            <AttributionCapture />
          </ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
