import type { Metadata } from "next";
// ── Task 3.7: SEO Enhancements ──────────────────────────────────────────────
// FAQ JSON-LD, ItemList, hreflang utilities added in Day 3

import { SITE_URL } from "@/lib/site-url";

/** Public, canonical address of a path: always easyheals.com, never a deployment URL. */
export function absoluteUrl(path = "/") {
  return new URL(path, SITE_URL).toString();
}

/**
 * JSON-LD text that is safe inside a <script> tag. Hospital, doctor and treatment names come from
 * the database (and partly from hospitals themselves), so a name holding "</script>" must not be
 * able to end the tag and run its own code. Escapes <, > and & (still valid JSON).
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

// ── JSON-LD Builders ──────────────────────────────────────────────────────────

export function buildHospitalJsonLd(h: {
  name: string;
  slug: string;
  city: string;
  state: string | null;
  addressLine1: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  description: string | null;
  rating: number;
  reviewCount: number;
  specialties: string[];
  seoKeywords?: string[] | null;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "MedicalBusiness",
    name: h.name,
    url: absoluteUrl(`/hospitals/${h.slug}`),
    description: h.description ?? undefined,
    telephone: h.phone ?? undefined,
    email: h.email ?? undefined,
    sameAs: h.website ? [h.website] : undefined,
    // keywords helps AI search crawlers (Gemini, Bing/Copilot, ChatGPT) understand context
    keywords: h.seoKeywords?.length ? h.seoKeywords.slice(0, 20).join(", ") : undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: h.addressLine1 ?? undefined,
      addressLocality: h.city,
      addressRegion: h.state ?? undefined,
      addressCountry: "IN",
    },
    aggregateRating:
      h.reviewCount > 0
        ? {
            "@type": "AggregateRating",
            ratingValue: h.rating.toFixed(1),
            reviewCount: h.reviewCount,
            bestRating: "5",
            worstRating: "1",
          }
        : undefined,
    medicalSpecialty: h.specialties.length ? h.specialties : undefined,
  };
}

export function buildDoctorJsonLd(d: {
  fullName: string;
  slug: string;
  specialization: string | null;
  qualifications: string[];
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  rating: number;
  reviewCount: number;
  yearsOfExperience: number | null;
  consultationFee: number | null;
  feeMin: number | null;
  feeMax: number | null;
  /** hospitals the doctor works at; network hospitals are marked as EasyHeals Network members */
  hospitals?: { name: string; slug: string; city?: string | null; isNetwork?: boolean }[];
  avatarUrl?: string | null;
  bio?: string | null;
  languages?: string[] | null;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Physician",
    name: d.fullName,
    url: absoluteUrl(`/doctors/${d.slug}`),
    telephone: d.phone ?? undefined,
    email: d.email ?? undefined,
    medicalSpecialty: d.specialization ?? undefined,
    image: d.avatarUrl || undefined,
    description: d.bio?.trim() ? clip(d.bio.trim().replace(/\s+/g, " "), 300) : undefined,
    knowsLanguage: d.languages?.length ? d.languages.slice(0, 8) : undefined,
    knowsAbout: d.qualifications.length ? d.qualifications : undefined,
    hospitalAffiliation: d.hospitals?.length
      ? d.hospitals.slice(0, 5).map((h) => ({
          "@type": "Hospital",
          name: h.name,
          url: absoluteUrl(`/hospitals/${h.slug}`),
          address: h.city ? { "@type": "PostalAddress", addressLocality: h.city, addressCountry: "IN" } : undefined,
          memberOf: h.isNetwork ? { "@type": "Organization", name: "EasyHeals Network", url: absoluteUrl("/") } : undefined,
        }))
      : undefined,
    address: d.city
      ? {
          "@type": "PostalAddress",
          addressLocality: d.city,
          addressRegion: d.state ?? undefined,
          addressCountry: "IN",
        }
      : undefined,
    aggregateRating:
      d.reviewCount > 0
        ? {
            "@type": "AggregateRating",
            ratingValue: d.rating.toFixed(1),
            reviewCount: d.reviewCount,
            bestRating: "5",
            worstRating: "1",
          }
        : undefined,
    priceRange:
      d.feeMin || d.feeMax
        ? `₹${d.feeMin ?? d.feeMax} – ₹${d.feeMax ?? d.feeMin}`
        : d.consultationFee
          ? `₹${d.consultationFee}`
          : undefined,
  };
}

export function buildTreatmentJsonLd(t: {
  slug: string;
  title: string;
  description: string | null;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "MedicalProcedure",
    name: t.title,
    url: absoluteUrl(`/treatments/${t.slug}`),
    description: t.description ?? undefined,
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; url: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildMetadata(input: {
  title: string;
  description: string;
  path?: string;
  keywords?: string[];
}): Metadata {
  const canonicalPath = input.path ?? "/";

  return {
    title: input.title,
    description: input.description,
    ...(input.keywords?.length ? { keywords: input.keywords } : {}),
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: input.title,
      description: input.description,
      url: absoluteUrl(canonicalPath),
      siteName: "EasyHeals Next",
      locale: "en_IN",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
    },
  };
}

// ── FAQ JSON-LD (Task 3.7) ────────────────────────────────────────────────────

export function buildFAQJsonLd(faqs: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

// ── ItemList JSON-LD for listing pages (Task 3.7) ─────────────────────────────

export function buildItemListJsonLd(
  items: Array<{ name: string; url: string; position?: number }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: item.position ?? idx + 1,
      name: item.name,
      url: absoluteUrl(item.url),
    })),
  };
}

// ── hreflang utility for multilingual pages (Task 3.7) ───────────────────────

const SUPPORTED_LOCALES = ["en", "hi", "mr", "ta", "te", "kn", "bn"] as const;
type SupportedLocale = typeof SUPPORTED_LOCALES[number];

// ISO 639-1 → BCP-47 locale tag map
const LOCALE_TAGS: Record<SupportedLocale, string> = {
  en: "en-IN",
  hi: "hi-IN",
  mr: "mr-IN",
  ta: "ta-IN",
  te: "te-IN",
  kn: "kn-IN",
  bn: "bn-IN",
};

/**
 * Returns hreflang alternate links for a given canonical path.
 * Pass to <link rel="alternate" hreflang="..."> in <head>.
 *
 * Next.js App Router: add to Metadata.alternates.languages.
 */
export function buildHreflangAlternates(
  path: string
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const locale of SUPPORTED_LOCALES) {
    const tag = LOCALE_TAGS[locale];
    // e.g. /hospitals → /hospitals?lang=hi  OR use i18n subpath if configured
    result[tag] = absoluteUrl(`${path}?lang=${locale}`);
  }
  // x-default → canonical English
  result["x-default"] = absoluteUrl(path);
  return result;
}

// ── Local Business schema for EasyHeals company ──────────────────────────────

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "EasyHeals Technologies Pvt. Ltd.",
    url: absoluteUrl("/"),
    logo: absoluteUrl("/logo.svg"),
    sameAs: [],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      areaServed: "IN",
      availableLanguage: SUPPORTED_LOCALES.map((l) => LOCALE_TAGS[l]),
    },
  };
}


// ── search-result wording for doctor and hospital pages ─────────────────────
// People search "dr name" or "hospital city"; the snippet should show the name,
// the place and that an appointment or enquiry is one tap away. Titles stay
// within ~60 characters (Google cuts them there) and descriptions within 155.

const clip = (text: string, max: number) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
};
const firstFit = (options: string[], max = 60) => options.find((o) => o.length <= max) ?? clip(options[options.length - 1], max);

export function buildDoctorSeo(input: {
  fullName: string;
  specialization?: string | null;
  hospitalName?: string | null;
  city?: string | null;
  state?: string | null;
  qualifications?: string[];
  /** in the EasyHeals Network: booking runs through us, so say so */
  isNetwork?: boolean;
}): { title: string; description: string } {
  const name = `Dr. ${input.fullName.replace(/^dr\.?\s+/i, "").trim()}`;
  const spec = input.specialization?.trim() || "";
  const city = input.city?.trim() || "";
  const hospital = input.hospitalName?.trim() || "";
  const place = [city, input.state?.trim()].filter(Boolean).join(", ");

  const title = firstFit([
    `${name} – ${[spec, hospital && `${hospital}`].filter(Boolean).join(" at ")}${city ? `, ${city}` : ""} | Book Appointment`,
    `${name} – ${spec || "Doctor"}${city ? `, ${city}` : ""} | Book Appointment`,
    `${name} – ${spec || "Doctor"}${city ? `, ${city}` : ""} | EasyHeals`,
    `${name} – ${spec || "Doctor"}${city ? `, ${city}` : ""}`,
    `${name} | Book Appointment`,
  ]);

  const quals = (input.qualifications ?? []).slice(0, 3).join(", ");
  const who = `${name}${quals ? ` (${quals})` : ""}${spec ? `, ${spec}` : ""}`;
  const where = [hospital, place].filter(Boolean).join(", ");
  const base = input.isNetwork
    ? `Book ${who}${where ? ` at ${where}` : ""} through the EasyHeals Network: confirmed appointment booking and help with prices. Free to enquire.`
    : `Book an appointment or send an enquiry for ${who}${where ? ` at ${where}` : ""}. See fees, timings and hospitals, with free help from EasyHeals.`;
  // patients abroad search for this too: say so when the whole sentence fits
  const abroad = " Free visa letter for patients from abroad.";
  const description = base.length + abroad.length <= 155 ? base + abroad : clip(base, 155);
  return { title, description };
}

export function buildHospitalSeo(input: {
  name: string;
  city?: string | null;
  state?: string | null;
  specialties?: string[];
  /** in the EasyHeals Network: appointment booking, admission support and price help go through us */
  isNetwork?: boolean;
}): { title: string; description: string } {
  const city = input.city?.trim() || "";
  const place = [city, input.state?.trim()].filter(Boolean).join(", ");
  const specs = (input.specialties ?? []).slice(0, 4).join(", ");

  const title = firstFit([
    ...(input.isNetwork ? [`${input.name}${city ? `, ${city}` : ""} – EasyHeals Network | Book`, `${input.name}${city ? `, ${city}` : ""} – EasyHeals Network`] : []),
    `${input.name}${city ? `, ${city}` : ""} – Doctors & Appointments | EasyHeals`,
    `${input.name}${city ? `, ${city}` : ""} – Book Appointment`,
    `${input.name}${city ? `, ${city}` : ""} | EasyHeals`,
    input.name,
  ]);
  const description = clip(
    input.isNetwork
      ? `${input.name}${place ? `, ${place}` : ""} is an EasyHeals Network hospital${specs ? ` for ${specs}` : ""}. We book your appointment, support your admission and help with prices. Free to enquire.`
      : `${input.name}${place ? `, ${place}` : ""}: find doctors${specs ? ` in ${specs}` : ""}, fees and facilities. Book an appointment or send an enquiry, with free help from EasyHeals.`,
    155,
  );
  return { title, description };
}
