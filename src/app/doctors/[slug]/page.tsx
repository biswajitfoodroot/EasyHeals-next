import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq, and } from "drizzle-orm";

import { AbroadSection } from "@/components/profiles/AbroadSection";
import { DoctorProfileClient } from "@/components/profiles/DoctorProfileClient";
import { dictionaries } from "@/i18n/translations";
import { doctorContact } from "@/lib/network-contact";
import { networkDoctorMatches } from "@/lib/network-match";
import { getDoctorProfileBySlug } from "@/lib/profile-data";
import { serializeJsonLd, absoluteUrl, buildBreadcrumbJsonLd, buildDoctorJsonLd, buildDoctorSeo, buildMetadata } from "@/lib/seo";
import { db } from "@/db/client";
import { providerAgreements } from "@/db/schema";

type Params = { params: Promise<{ slug: string }> };

export const revalidate = 3600;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getDoctorProfileBySlug(slug);

  if (!profile) {
    return buildMetadata({
      title: "Doctor Not Found",
      description: "The requested doctor profile is unavailable.",
      path: `/doctors/${slug}`,
    });
  }

  const doctor = profile.doctor;
  const home = profile.affiliations.find((a) => a.isPrimary) ?? profile.affiliations[0];
  // booked through EasyHeals: the doctor has a network agreement, or works at a network hospital
  let isNetwork = Boolean(profile.atNetworkHospital);
  if (!isNetwork && doctor.id) {
    const [agreement] = await db
      .select({ tierCode: providerAgreements.tierCode })
      .from(providerAgreements)
      .where(and(eq(providerAgreements.doctorId, doctor.id), eq(providerAgreements.status, "accepted")))
      .limit(1);
    isNetwork = Boolean(agreement?.tierCode);
  }
  const { title, description } = buildDoctorSeo({
    isNetwork,
    fullName: doctor.fullName,
    specialization: doctor.specialization,
    hospitalName: home?.hospital.name,
    city: doctor.city ?? home?.hospital.city,
    state: doctor.state ?? home?.hospital.state,
    qualifications: doctor.qualifications,
  });

  return buildMetadata({ title, description, path: `/doctors/${doctor.slug}` });
}

export default async function DoctorDetailPage({ params }: Params) {
  const { slug } = await params;
  const profile = await getDoctorProfileBySlug(slug);

  if (!profile) {
    notFound();
  }

  const { doctor } = profile;

  // Check EasyHeals Network partnership (solo doctor agreement)
  let networkTierCode: string | null = null;
  if (doctor.id) {
    const [agreement] = await db
      .select({ tierCode: providerAgreements.tierCode })
      .from(providerAgreements)
      .where(and(
        eq(providerAgreements.doctorId, doctor.id),
        eq(providerAgreements.status, "accepted"),
      ))
      .limit(1);
    networkTierCode = agreement?.tierCode ?? null;
  }

  // A doctor on the network (their own agreement) shows no contact either; a doctor at a network
  // hospital was already cleared when the profile was read (see getDoctorProfileBySlug).
  const shownDoctor = doctorContact(doctor, Boolean(networkTierCode));

  // network specialists of the same speciality, nearest first (replaces the old "nearby" list); never breaks the page
  const networkMatches = await networkDoctorMatches(db, {
    doctorId: doctor.id,
    city: doctor.city ?? profile.affiliations?.[0]?.hospital?.city ?? null,
    specialization: doctor.specialization,
  }).catch(() => []);

  const jsonLd = [
    buildDoctorJsonLd({
      ...shownDoctor,
      hospitals: (profile.affiliations ?? []).map((a) => ({ name: a.hospital.name, slug: a.hospital.slug, city: a.hospital.city, isNetwork: a.hospital.isNetwork })),
    }),
    // the visible "consulting from abroad" answers, in English for search engines
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: ([["q1", "a1"], ["q2", "a2"], ["q3", "a3"]] as const).map(([q, a]) => ({
        "@type": "Question",
        name: dictionaries.en.abroad[q],
        acceptedAnswer: { "@type": "Answer", text: dictionaries.en.abroad[a] },
      })),
    },
    buildBreadcrumbJsonLd([
      { name: "Home", url: absoluteUrl("/") },
      { name: "Doctors", url: absoluteUrl("/doctors") },
      { name: doctor.fullName, url: absoluteUrl(`/doctors/${doctor.slug}`) },
    ]),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <DoctorProfileClient data={{ ...profile, doctor: shownDoctor, networkTierCode, networkMatches }} />
      <AbroadSection />
    </>
  );
}
