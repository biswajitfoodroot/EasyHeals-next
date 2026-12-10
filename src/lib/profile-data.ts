import { and, asc, desc, eq, inArray, isNotNull, like, ne, not, or, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { doctorHospitalAffiliations, doctors, hospitalListingPackages, hospitals, patientReviews, providerAgreements, taxonomyNodes } from "@/db/schema";
import { enrichDoctorProfile } from "@/lib/doctor-enrich";
import { doctorContact, hospitalContact, isNetworkHospital } from "@/lib/network-contact";
import { domesticScope } from "@/lib/network-scope";
import { buildDirectionsUrl, buildEmbedMapUrl, formatHospitalLocation, parseJsonRecord, parseStringArray } from "@/lib/profiles";

// Network hospitals are listed in full rather than paged; this is only a safety cap.
export const NETWORK_DIRECTORY_LIMIT = 1000;

// A hospital is in the network when it has an accepted agreement with a tier.
// `hospitals.id` is written literally so the subquery correlates with the outer table.
// Subqueries (not a JOIN) avoid fan-out when a hospital has multiple agreements.
export const hospitalNetworkTierCode = sql<string | null>`(SELECT tier_code FROM provider_agreements WHERE hospital_id = hospitals.id AND status = 'accepted' AND tier_code IS NOT NULL AND ${domesticScope("hospitals.id")} LIMIT 1)`;
// The agreement behind that tier, so an admin screen can end it (same row, same conditions).
export const hospitalNetworkAgreementId = sql<string | null>`(SELECT id FROM provider_agreements WHERE hospital_id = hospitals.id AND status = 'accepted' AND tier_code IS NOT NULL AND ${domesticScope("hospitals.id")} LIMIT 1)`;
// (defined with the rest of the network contact rule, re-exported for existing callers)
export { isNetworkHospital };

export async function listHospitalsDirectory(limit = 100, offset = 0, q?: string, city?: string, networkOnly = false) {
  const rows = await db
    .select({
      id: hospitals.id,
      slug: hospitals.slug,
      name: hospitals.name,
      city: hospitals.city,
      state: hospitals.state,
      specialties: hospitals.specialties,
      rating: hospitals.rating,
      verified: hospitals.verified,
      communityVerified: hospitals.communityVerified,
      reviewCount: hospitals.reviewCount,
      description: sql<string>`substr(${hospitals.description}, 1, 90)`,
      isPrivate: hospitals.isPrivate,
      isActive: hospitals.isActive,
      networkTierCode: hospitalNetworkTierCode,
    })
    .from(hospitals)
    .where(and(
      eq(hospitals.isActive, true),
      eq(hospitals.isPrivate, true),
      networkOnly ? isNetworkHospital : undefined,
      city ? eq(hospitals.city, city) : undefined,
      q?.trim() ? or(
        like(hospitals.name, `%${q.trim()}%`),
        like(hospitals.city, `%${q.trim()}%`),
        like(hospitals.description, `%${q.trim()}%`),
      ) : undefined,
    ))
    .orderBy(desc(hospitals.verified), desc(hospitals.rating), asc(hospitals.name))
    .limit(limit + 1)
    .offset(offset);

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => ({
    ...row,
    specialties: parseStringArray(row.specialties),
    rating: row.rating ?? 0,
    verified: Boolean(row.verified),
    communityVerified: Boolean(row.communityVerified),
    reviewCount: row.reviewCount ?? 0,
    networkTierCode: row.networkTierCode ?? null,
  }));

  return { items, hasMore };
}

export async function listHospitalsFilterMeta() {
  const rows = await db
    .select({ city: hospitals.city, specialties: hospitals.specialties })
    .from(hospitals)
    .where(and(eq(hospitals.isActive, true), eq(hospitals.isPrivate, true)));

  return rows.map((r) => ({
    city: r.city,
    specialties: parseStringArray(r.specialties),
  }));
}

export async function listDoctorsDirectory(limit = 100, offset = 0, q?: string, city?: string, speaks?: string) {
  const rows = await db
    .select({
      id: doctors.id,
      slug: doctors.slug,
      fullName: doctors.fullName,
      specialization: doctors.specialization,
      city: doctors.city,
      state: doctors.state,
      specialties: doctors.specialties,
      rating: doctors.rating,
      verified: doctors.verified,
      reviewCount: doctors.reviewCount,
      yearsOfExperience: doctors.yearsOfExperience,
    })
    .from(doctors)
    .where(and(
      eq(doctors.isActive, true),
      city ? eq(doctors.city, city) : undefined,
      speaks ? like(doctors.languages, `%"${speaks}"%`) : undefined,
      q?.trim() ? or(
        like(doctors.fullName, `%${q.trim()}%`),
        like(doctors.specialization, `%${q.trim()}%`),
        like(doctors.city, `%${q.trim()}%`),
      ) : undefined,
    ))
    .orderBy(desc(doctors.verified), desc(doctors.rating), asc(doctors.fullName))
    .limit(limit + 1)
    .offset(offset);

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => ({
    ...row,
    specialties: parseStringArray(row.specialties),
    rating: row.rating ?? 0,
    verified: Boolean(row.verified),
    reviewCount: row.reviewCount ?? 0,
  }));

  return { items, hasMore };
}

export async function getHospitalProfileBySlug(slug: string) {
  const [hospital] = await db
    .select()
    .from(hospitals)
    .where(and(eq(hospitals.isActive, true), eq(hospitals.slug, slug)))
    .limit(1);

  if (!hospital) return null;

  const affiliations = await db
    .select({
      affiliationId: doctorHospitalAffiliations.id,
      role: doctorHospitalAffiliations.role,
      schedule: doctorHospitalAffiliations.schedule,
      feeMin: doctorHospitalAffiliations.feeMin,
      feeMax: doctorHospitalAffiliations.feeMax,
      isPrimary: doctorHospitalAffiliations.isPrimary,
      doctorId: doctors.id,
      doctorSlug: doctors.slug,
      doctorName: doctors.fullName,
      doctorSpecialization: doctors.specialization,
      doctorSpecialties: doctors.specialties,
      doctorQualifications: doctors.qualifications,
      doctorQualification: doctors.qualification,
      doctorAvatarUrl: doctors.avatarUrl,
      doctorExperience: doctors.yearsOfExperience,
      doctorRating: doctors.rating,
      doctorReviewCount: doctors.reviewCount,
      doctorVerified: doctors.verified,
    })
    .from(doctorHospitalAffiliations)
    .innerJoin(doctors, eq(doctorHospitalAffiliations.doctorId, doctors.id))
    .where(
      and(
        eq(doctorHospitalAffiliations.hospitalId, hospital.id),
        eq(doctorHospitalAffiliations.isActive, true),
        eq(doctors.isActive, true),
      ),
    )
    .orderBy(desc(doctorHospitalAffiliations.isPrimary), asc(doctors.fullName))
    .limit(100);

  const packagesRows = await db
    .select({
      id: hospitalListingPackages.id,
      packageName: hospitalListingPackages.packageName,
      procedureName: hospitalListingPackages.procedureName,
      department: hospitalListingPackages.department,
      priceMin: hospitalListingPackages.priceMin,
      priceMax: hospitalListingPackages.priceMax,
      currency: hospitalListingPackages.currency,
      lengthOfStay: hospitalListingPackages.lengthOfStay,
      inclusions: hospitalListingPackages.inclusions,
    })
    .from(hospitalListingPackages)
    .where(and(eq(hospitalListingPackages.hospitalId, hospital.id), eq(hospitalListingPackages.isActive, true)))
    .orderBy(asc(hospitalListingPackages.packageName))
    .limit(50);

  const relatedRows = await db
    .select({
      id: hospitals.id,
      name: hospitals.name,
      slug: hospitals.slug,
      city: hospitals.city,
      state: hospitals.state,
      rating: hospitals.rating,
      specialties: hospitals.specialties,
      addressLine1: hospitals.addressLine1,
      latitude: hospitals.latitude,
      longitude: hospitals.longitude,
    })
    .from(hospitals)
    .where(
      and(
        eq(hospitals.isActive, true),
        eq(hospitals.isPrivate, true),
        ne(hospitals.id, hospital.id),
        or(eq(hospitals.city, hospital.city), like(hospitals.city, `%${hospital.city}%`)),
      ),
    )
    .orderBy(desc(hospitals.rating), asc(hospitals.name))
    .limit(12);

  // Fetch approved patient reviews for this hospital
  const reviewRows = await db
    .select({
      id: patientReviews.id,
      patientName: patientReviews.patientName,
      rating: patientReviews.rating,
      title: patientReviews.title,
      body: patientReviews.body,
      visitDate: patientReviews.visitDate,
      createdAt: patientReviews.createdAt,
    })
    .from(patientReviews)
    .where(and(
      eq(patientReviews.entityType, "hospital"),
      eq(patientReviews.entityId, hospital.id),
      eq(patientReviews.status, "approved"),
    ))
    .orderBy(desc(patientReviews.createdAt))
    .limit(20);

  const mainAddress = formatHospitalLocation({
    addressLine1: hospital.addressLine1,
    city: hospital.city,
    state: hospital.state,
  });

  return {
    hospital: {
      ...hospital,
      specialties: parseStringArray(hospital.specialties),
      facilities: parseStringArray(hospital.facilities),
      photos: parseStringArray(hospital.photos, 24),
      accreditations: parseStringArray(hospital.accreditations),
      workingHours: parseJsonRecord(hospital.workingHours),
      feesRange: parseJsonRecord(hospital.feesRange),
      addressLabel: mainAddress,
      map: {
        embedUrl: buildEmbedMapUrl({
          latitude: hospital.latitude,
          longitude: hospital.longitude,
          address: mainAddress,
        }),
        directionsUrl: buildDirectionsUrl({
          latitude: hospital.latitude,
          longitude: hospital.longitude,
          address: mainAddress,
        }),
      },
    },
    packages: packagesRows.map((row) => ({
      id: row.id,
      packageName: row.packageName,
      procedureName: row.procedureName,
      department: row.department,
      priceMin: row.priceMin,
      priceMax: row.priceMax,
      currency: row.currency,
      lengthOfStay: row.lengthOfStay,
      inclusions: Array.isArray((row.inclusions as unknown)) ? (row.inclusions as unknown as string[]) : [],
    })),
    doctors: affiliations.map((row) => {
      const qualificationCandidates = [
        ...parseStringArray(row.doctorQualifications),
        ...parseStringArray(row.doctorQualification),
      ];
      const qualifications = Array.from(new Set(qualificationCandidates));
      return {
        id: row.doctorId,
        slug: row.doctorSlug,
        name: row.doctorName,
        specialization: row.doctorSpecialization,
        specialties: parseStringArray(row.doctorSpecialties),
        qualifications,
        avatarUrl: row.doctorAvatarUrl,
        yearsOfExperience: row.doctorExperience,
        rating: row.doctorRating ?? 0,
        reviewCount: row.doctorReviewCount ?? 0,
        verified: Boolean(row.doctorVerified),
        role: row.role,
        schedule: parseJsonRecord(row.schedule),
        feeMin: row.feeMin,
        feeMax: row.feeMax,
        isPrimary: Boolean(row.isPrimary),
        profileUrl: `/doctors/${row.doctorSlug}`,
      };
    }),
    nearbyHospitals: relatedRows.slice(0, 6).map((row) => ({
      ...row,
      rating: row.rating ?? 0,
      specialties: parseStringArray(row.specialties),
      profileUrl: `/hospitals/${row.slug}`,
      mapUrl: buildDirectionsUrl({
        latitude: row.latitude,
        longitude: row.longitude,
        address: formatHospitalLocation({ addressLine1: row.addressLine1, city: row.city, state: row.state }),
      }),
    })),
    reviews: reviewRows.map((r) => ({
      id: r.id,
      patientName: r.patientName ?? "Anonymous",
      rating: r.rating,
      title: r.title ?? null,
      body: r.body ?? null,
      visitDate: r.visitDate instanceof Date ? r.visitDate.toISOString() : r.visitDate ?? null,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt ?? null,
    })),
  };
}

export async function getDoctorProfileBySlug(slug: string) {
  const [doctor] = await db
    .select()
    .from(doctors)
    .where(and(eq(doctors.isActive, true), eq(doctors.slug, slug)))
    .limit(1);

  if (!doctor) return null;

  // First-time visit: auto-enrich from AI (Google Search Grounding via Gemini)
  // Subsequent visits use cached data from the DB (aiEnrichedAt is set)
  if (!doctor.aiEnrichedAt) {
    await enrichDoctorProfile(doctor.id, doctor.fullName, doctor.city);
    // Refetch to get updated fields (bio, qualifications, aiReviewSummary, etc.)
    const [enriched] = await db.select().from(doctors).where(eq(doctors.id, doctor.id)).limit(1);
    if (enriched) Object.assign(doctor, enriched);
  }

  // Build a nearby-doctors query using doctor.city if available now;
  // fall back to the first affiliation's hospital city after affiliations resolve.
  const nearbyQuery = (cityHint: string) =>
    db
      .select({
        id: doctors.id,
        slug: doctors.slug,
        fullName: doctors.fullName,
        specialization: doctors.specialization,
        specialties: doctors.specialties,
        city: doctors.city,
        state: doctors.state,
        rating: doctors.rating,
        reviewCount: doctors.reviewCount,
        verified: doctors.verified,
      })
      .from(doctors)
      .where(
        and(
          eq(doctors.isActive, true),
          ne(doctors.id, doctor.id),
          or(eq(doctors.city, cityHint), like(doctors.city, `%${cityHint}%`)),
        ),
      )
      .orderBy(desc(doctors.rating), asc(doctors.fullName))
      .limit(8);

  // Run all three independent queries in parallel.
  // Nearby doctors can start immediately if doctor.city is known; otherwise deferred.
  const [affiliationRows, pastAffiliationRows, nearbyDoctorsEarly] = await Promise.all([
    db
      .select({
        affiliationId: doctorHospitalAffiliations.id,
        role: doctorHospitalAffiliations.role,
        schedule: doctorHospitalAffiliations.schedule,
        feeMin: doctorHospitalAffiliations.feeMin,
        feeMax: doctorHospitalAffiliations.feeMax,
        isPrimary: doctorHospitalAffiliations.isPrimary,
        hospitalId: hospitals.id,
        hospitalSlug: hospitals.slug,
        hospitalName: hospitals.name,
        hospitalCity: hospitals.city,
        hospitalState: hospitals.state,
        hospitalAddressLine1: hospitals.addressLine1,
        hospitalPhone: hospitals.phone,
        hospitalIsNetwork: sql<number>`${isNetworkHospital}`,
        hospitalRating: hospitals.rating,
        hospitalReviewCount: hospitals.reviewCount,
        hospitalSpecialties: hospitals.specialties,
        hospitalVerified: hospitals.verified,
        latitude: hospitals.latitude,
        longitude: hospitals.longitude,
      })
      .from(doctorHospitalAffiliations)
      .innerJoin(hospitals, eq(doctorHospitalAffiliations.hospitalId, hospitals.id))
      .where(
        and(
          eq(doctorHospitalAffiliations.doctorId, doctor.id),
          eq(doctorHospitalAffiliations.isActive, true),
          eq(doctorHospitalAffiliations.affiliationStatus, "active"),
          eq(hospitals.isActive, true),
          // Exclude rows whose role text indicates a past relationship (ingestion artefact)
          not(like(doctorHospitalAffiliations.role, "Previously%")),
        ),
      )
      .orderBy(desc(doctorHospitalAffiliations.isPrimary), desc(hospitals.rating), asc(hospitals.name))
      .limit(100),

    // Past affiliations — inactive, removed/declined, OR role flagged as "Previously worked at"
    db
      .select({
        affiliationId: doctorHospitalAffiliations.id,
        role: doctorHospitalAffiliations.role,
        affiliationStatus: doctorHospitalAffiliations.affiliationStatus,
        hospitalId: hospitals.id,
        hospitalSlug: hospitals.slug,
        hospitalName: hospitals.name,
        hospitalCity: hospitals.city,
        hospitalState: hospitals.state,
      })
      .from(doctorHospitalAffiliations)
      .innerJoin(hospitals, eq(doctorHospitalAffiliations.hospitalId, hospitals.id))
      .where(
        and(
          eq(doctorHospitalAffiliations.doctorId, doctor.id),
          or(
            eq(doctorHospitalAffiliations.isActive, false),
            inArray(doctorHospitalAffiliations.affiliationStatus, ["removed", "declined"]),
            like(doctorHospitalAffiliations.role, "Previously%"),
          ),
        ),
      )
      .orderBy(asc(hospitals.name))
      .limit(50),

    // Start nearby-doctors query in parallel when doctor.city is already known
    doctor.city ? nearbyQuery(doctor.city) : Promise.resolve([]),
  ]);

  // If doctor.city was null, fall back to the first affiliation's hospital city
  const cityHint = doctor.city ?? affiliationRows[0]?.hospitalCity ?? null;
  const nearbyDoctors =
    nearbyDoctorsEarly.length > 0
      ? nearbyDoctorsEarly
      : cityHint
        ? await nearbyQuery(cityHint)
        : [];

  const doctorQualifications = Array.from(new Set([
    ...parseStringArray(doctor.qualifications),
    ...parseStringArray(doctor.qualification),
  ]));

  // A doctor at a network hospital shows no phone or email; patients use the enquiry button.
  const atNetworkHospital = affiliationRows.some((row) => Boolean(row.hospitalIsNetwork));

  return {
    doctor: {
      ...doctorContact(doctor, atNetworkHospital),
      specialties: parseStringArray(doctor.specialties),
      qualifications: doctorQualifications,
      languages: parseStringArray(doctor.languages),
      consultationHours: parseJsonRecord(doctor.consultationHours),
      locationLabel: [doctor.city, doctor.state].filter(Boolean).join(", "),
    },
    /** works at an EasyHeals network hospital: booking goes through EasyHeals */
    atNetworkHospital,
    affiliations: affiliationRows.map((row) => ({
      affiliationId: row.affiliationId,
      role: row.role,
      schedule: parseJsonRecord(row.schedule),
      feeMin: row.feeMin,
      feeMax: row.feeMax,
      isPrimary: Boolean(row.isPrimary),
      hospital: {
        id: row.hospitalId,
        slug: row.hospitalSlug,
        name: row.hospitalName,
        city: row.hospitalCity,
        state: row.hospitalState,
        isNetwork: Boolean(row.hospitalIsNetwork),
        // a network hospital is reached through EasyHeals, never by its own number
        phone: hospitalContact({ phone: row.hospitalPhone }, Boolean(row.hospitalIsNetwork)).phone,
        rating: row.hospitalRating ?? 0,
        reviewCount: row.hospitalReviewCount ?? 0,
        verified: Boolean(row.hospitalVerified),
        specialties: parseStringArray(row.hospitalSpecialties),
        profileUrl: `/hospitals/${row.hospitalSlug}`,
        directionsUrl: buildDirectionsUrl({
          latitude: row.latitude,
          longitude: row.longitude,
          address: formatHospitalLocation({
            addressLine1: row.hospitalAddressLine1,
            city: row.hospitalCity,
            state: row.hospitalState,
          }),
        }),
      },
    })),
    pastAffiliations: pastAffiliationRows.map((row) => ({
      affiliationId: row.affiliationId,
      role: row.role,
      affiliationStatus: row.affiliationStatus,
      hospital: {
        id: row.hospitalId,
        slug: row.hospitalSlug,
        name: row.hospitalName,
        city: row.hospitalCity,
        state: row.hospitalState,
        profileUrl: `/hospitals/${row.hospitalSlug}`,
      },
    })),
    nearbyDoctors: nearbyDoctors.map((row) => ({
      id: row.id,
      slug: row.slug,
      fullName: row.fullName,
      specialization: row.specialization,
      specialties: parseStringArray(row.specialties),
      city: row.city,
      state: row.state,
      rating: row.rating ?? 0,
      reviewCount: row.reviewCount ?? 0,
      verified: Boolean(row.verified),
      profileUrl: `/doctors/${row.slug}`,
    })),
  };
}

export async function getTreatmentProfileBySlug(slug: string) {
  const [node] = await db
    .select()
    .from(taxonomyNodes)
    .where(and(eq(taxonomyNodes.slug, slug), eq(taxonomyNodes.isActive, true)))
    .limit(1);

  if (!node) return null;

  const [allHospitals, allDoctors] = await Promise.all([
    db
      .select({
        id: hospitals.id,
        slug: hospitals.slug,
        name: hospitals.name,
        city: hospitals.city,
        state: hospitals.state,
        rating: hospitals.rating,
        reviewCount: hospitals.reviewCount,
        specialties: hospitals.specialties,
        addressLine1: hospitals.addressLine1,
        latitude: hospitals.latitude,
        longitude: hospitals.longitude,
        verified: hospitals.verified,
      })
      .from(hospitals)
      .where(and(eq(hospitals.isActive, true), eq(hospitals.isPrivate, true)))
      .orderBy(desc(hospitals.verified), desc(hospitals.rating), asc(hospitals.name))
      .limit(300),
    db
      .select({
        id: doctors.id,
        slug: doctors.slug,
        fullName: doctors.fullName,
        specialization: doctors.specialization,
        specialties: doctors.specialties,
        city: doctors.city,
        state: doctors.state,
        rating: doctors.rating,
        reviewCount: doctors.reviewCount,
        verified: doctors.verified,
        yearsOfExperience: doctors.yearsOfExperience,
        consultationFee: doctors.consultationFee,
      })
      .from(doctors)
      .where(eq(doctors.isActive, true))
      .orderBy(desc(doctors.verified), desc(doctors.rating), asc(doctors.fullName))
      .limit(300),
  ]);

  const title = node.title.toLowerCase();

  // Extract meaningful keywords from the treatment title for broader matching.
  // e.g. "Knee Replacement Surgery" → ["knee", "replacement", "surgery"]
  // Stops words and very short tokens are excluded to avoid false positives.
  const STOP_WORDS = new Set(["and", "or", "for", "the", "of", "in", "at", "to", "by", "with", "from", "a", "an", "is", "on"]);
  const titleKeywords = title
    .split(/[\s\-\/,&]+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ""))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  /** Returns true if any meaningful keyword from the treatment title appears in the candidate string. */
  function keywordMatch(candidate: string): boolean {
    const c = candidate.toLowerCase();
    // Exact bidirectional substring match (original logic — fast for common cases)
    if (c.includes(title) || title.includes(c)) return true;
    // Keyword match — any significant word from title found in candidate
    return titleKeywords.some((kw) => c.includes(kw));
  }

  const relatedHospitals = allHospitals
    .filter((h) => parseStringArray(h.specialties).some((s) => keywordMatch(s)))
    .slice(0, 12)
    .map((h) => ({
      id: h.id,
      slug: h.slug,
      name: h.name,
      city: h.city,
      state: h.state,
      rating: h.rating ?? 0,
      reviewCount: h.reviewCount ?? 0,
      specialties: parseStringArray(h.specialties),
      verified: Boolean(h.verified),
      profileUrl: `/hospitals/${h.slug}`,
      directionsUrl: buildDirectionsUrl({
        latitude: h.latitude,
        longitude: h.longitude,
        address: formatHospitalLocation({ addressLine1: h.addressLine1, city: h.city, state: h.state }),
      }),
    }));

  const relatedDoctors = allDoctors
    .filter((d) => {
      const spec = d.specialization ?? "";
      const specs = parseStringArray(d.specialties);
      return keywordMatch(spec) || specs.some((s) => keywordMatch(s));
    })
    .slice(0, 12)
    .map((d) => ({
      id: d.id,
      slug: d.slug,
      fullName: d.fullName,
      specialization: d.specialization,
      specialties: parseStringArray(d.specialties),
      city: d.city,
      state: d.state,
      rating: d.rating ?? 0,
      reviewCount: d.reviewCount ?? 0,
      verified: Boolean(d.verified),
      yearsOfExperience: d.yearsOfExperience,
      consultationFee: d.consultationFee,
      profileUrl: `/doctors/${d.slug}`,
    }));

  return {
    treatment: {
      id: node.id,
      slug: node.slug,
      title: node.title,
      type: node.type,
      description: node.description,
      metadata: node.metadata ?? null,
    },
    relatedHospitals,
    relatedDoctors,
  };
}

export async function listAllSlugs() {
  if (!process.env.TURSO_DATABASE_URL) {
    const none: { slug: string; changed: Date | null }[] = [];
    return { hospitals: none, doctors: none, treatments: none };
  }

  // with the record's own last change (treatments only keep when they were added), for the sitemap
  const [hospitalSlugs, doctorSlugs, treatmentSlugs] = await Promise.all([
    db.select({ slug: hospitals.slug, changed: hospitals.updatedAt }).from(hospitals).where(and(eq(hospitals.isActive, true), eq(hospitals.isPrivate, true))),
    db.select({ slug: doctors.slug, changed: doctors.updatedAt }).from(doctors).where(eq(doctors.isActive, true)),
    db.select({ slug: taxonomyNodes.slug, changed: taxonomyNodes.createdAt }).from(taxonomyNodes).where(eq(taxonomyNodes.isActive, true)),
  ]);
  return { hospitals: hospitalSlugs, doctors: doctorSlugs, treatments: treatmentSlugs };
}
