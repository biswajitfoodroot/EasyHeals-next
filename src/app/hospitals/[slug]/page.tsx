import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq, and } from "drizzle-orm";

import { AbroadSection } from "@/components/profiles/AbroadSection";
import { HospitalProfileClient } from "@/components/profiles/HospitalProfileClient";
import { dictionaries } from "@/i18n/translations";
import { hospitalContact } from "@/lib/network-contact";
import { networkHospitalMatches } from "@/lib/network-match";
import { getHospitalProfileBySlug } from "@/lib/profile-data";
import { serializeJsonLd, absoluteUrl, buildBreadcrumbJsonLd, buildHospitalJsonLd, buildHospitalSeo, buildMetadata } from "@/lib/seo";
import { db } from "@/db/client";
import { providerAgreements } from "@/db/schema";
import { domesticScope } from "@/lib/network-scope";

type Params = { params: Promise<{ slug: string }> };

export const revalidate = 3600;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getHospitalProfileBySlug(slug);

  if (!profile) {
    return buildMetadata({
      title: "Hospital Not Found",
      description: "The requested hospital profile is unavailable.",
      path: `/hospitals/${slug}`,
    });
  }

  const hospital = profile.hospital;
  let isNetwork = false;
  if (hospital.id) {
    const [agreement] = await db
      .select({ tierCode: providerAgreements.tierCode })
      .from(providerAgreements)
      .where(and(eq(providerAgreements.hospitalId, hospital.id), eq(providerAgreements.status, "accepted"), domesticScope()))
      .limit(1);
    isNetwork = Boolean(agreement?.tierCode);
  }
  const { title, description } = buildHospitalSeo({
    isNetwork,
    name: hospital.name,
    city: hospital.city,
    state: hospital.state,
    specialties: hospital.specialties,
  });

  return buildMetadata({
    title,
    description,
    path: `/hospitals/${hospital.slug}`,
    keywords: Array.isArray(hospital.seoKeywords) && hospital.seoKeywords.length > 0
      ? hospital.seoKeywords
      : undefined,
  });
}

export default async function HospitalDetailPage({ params }: Params) {
  const { slug } = await params;
  const profile = await getHospitalProfileBySlug(slug);

  if (!profile) {
    notFound();
  }

  const { hospital } = profile;

  // Check EasyHeals Network partnership
  let networkTierCode: string | null = null;
  if (hospital.id) {
    const [agreement] = await db
      .select({ tierCode: providerAgreements.tierCode })
      .from(providerAgreements)
      .where(and(
        eq(providerAgreements.hospitalId, hospital.id),
        eq(providerAgreements.status, "accepted"),
        domesticScope(),
      ))
      .limit(1);
    networkTierCode = agreement?.tierCode ?? null;
  }

  // A network hospital is reached through EasyHeals: its own phone, emails and contact people are
  // replaced before anything goes to the browser, and no telephone or email is given to search engines.
  const isNetwork = Boolean(networkTierCode);
  const shownHospital = hospitalContact(hospital, isNetwork);

  // network hospitals with the same departments (replaces the old "nearby" list); never breaks the page
  const networkMatches = await networkHospitalMatches(db, {
    limit: 60, // every match: the page shows a few and offers the rest
    hospitalId: hospital.id,
    city: hospital.city,
    latitude: hospital.latitude,
    longitude: hospital.longitude,
    // many hospitals list no departments: then use what their affiliated doctors practise
    departments: hospital.specialties.length > 0
      ? hospital.specialties
      : profile.doctors.flatMap((doctor) => [doctor.specialization, ...doctor.specialties]).filter((name): name is string => Boolean(name)),
  }).catch(() => []);

  const jsonLd = [
    buildHospitalJsonLd(isNetwork ? { ...hospital, phone: null, email: null } : hospital),
    // the visible "consulting from abroad" answers, in English for search engines
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: ([["hospitalQ1", "hospitalA1"], ["q2", "a2"], ["q3", "a3"]] as const).map(([q, a]) => ({
        "@type": "Question",
        name: dictionaries.en.abroad[q],
        acceptedAnswer: { "@type": "Answer", text: dictionaries.en.abroad[a] },
      })),
    },
    buildBreadcrumbJsonLd([
      { name: "Home", url: absoluteUrl("/") },
      { name: "Hospitals", url: absoluteUrl("/hospitals") },
      { name: hospital.name, url: absoluteUrl(`/hospitals/${hospital.slug}`) },
    ]),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <HospitalProfileClient data={{ ...profile, hospital: shownHospital, networkTierCode, networkMatches }} />
      <AbroadSection kind="hospital" />
    </>
  );
}
