/**
 * Reading the onboarding pipeline: the hospital list with its columns and filters (item 36),
 * the advisor's queue (item 38) and one hospital's record.
 *
 * The directory is a few hundred hospitals, so it is read once and filtered here; the API still
 * returns at most 100 rows at a time.
 */
import { and, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";

import { mtEnquiries } from "@/db/mt-schema";
import { hospitalCrmSync, hospitalNetworkTerms, hospitalOutreach, hospitalOutreachActivities } from "@/db/onboarding-schema";
import { appointments, doctorHospitalAffiliations, hospitals, leads, providerAgreements, roles, searchLogs, userRoleMap, users } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { agreementState, currentAgreement, isOverdue, originLabel, priorityScore, stageOf, type AgreementState, type Stage } from "@/lib/onboarding/rules";

type Db = typeof AppDb;
const DAY = 24 * 60 * 60 * 1000;

export type OnboardingRow = {
  id: string;
  name: string;
  city: string;
  origin: string;
  stage: Stage;
  agreement: AgreementState;
  tier: string | null;
  domestic: boolean;
  international: boolean;
  advisorId: string | null;
  advisorName: string | null;
  lastContactAt: string | null;
  nextFollowUpAt: string | null;
  overdue: boolean;
  inCrm: boolean;
  /** appointment, callback and international requests for this hospital in the last 90 days */
  requests: number;
  doctors: number;
  rating: number;
  priority: number;
};

const toMap = (rows: { key: string | null; count: number }[]) => new Map(rows.filter((r) => r.key).map((r) => [r.key as string, Number(r.count)]));

/** A count from a table that may not exist yet in every setup; the pipeline works without it. */
const optional = async <T>(query: Promise<T[]>): Promise<T[]> => query.catch(() => []);

export async function loadOnboardingRows(db: Db, now = new Date()): Promise<OnboardingRow[]> {
  const since = new Date(now.getTime() - 90 * DAY);
  const count = sql<number>`count(*)`;
  const [hospitalRows, agreements, outreach, terms, appointmentCounts, leadCounts, enquiryCounts, doctorCounts, searchCounts] = await Promise.all([
    db.select({ id: hospitals.id, name: hospitals.name, city: hospitals.city, source: hospitals.source, rating: hospitals.rating, reviewCount: hospitals.reviewCount, crmHospitalId: hospitals.crmHospitalId }).from(hospitals).where(eq(hospitals.isActive, true)),
    db.select({ hospitalId: providerAgreements.hospitalId, status: providerAgreements.status, tierCode: providerAgreements.tierCode }).from(providerAgreements).where(isNotNull(providerAgreements.hospitalId)),
    db.select().from(hospitalOutreach),
    db.select({ hospitalId: hospitalNetworkTerms.hospitalId, domestic: hospitalNetworkTerms.domestic, international: hospitalNetworkTerms.international }).from(hospitalNetworkTerms),
    optional(db.select({ key: appointments.hospitalId, count }).from(appointments).where(gte(appointments.createdAt, since)).groupBy(appointments.hospitalId)),
    optional(db.select({ key: leads.hospitalId, count }).from(leads).where(gte(leads.createdAt, since)).groupBy(leads.hospitalId)),
    optional(db.select({ key: mtEnquiries.hospitalId, count }).from(mtEnquiries).where(gte(mtEnquiries.createdAt, since)).groupBy(mtEnquiries.hospitalId)),
    optional(db.select({ key: doctorHospitalAffiliations.hospitalId, count }).from(doctorHospitalAffiliations).where(eq(doctorHospitalAffiliations.isActive, true)).groupBy(doctorHospitalAffiliations.hospitalId)),
    optional(db.select({ key: sql<string>`lower(${searchLogs.city})`, count }).from(searchLogs).where(gte(searchLogs.createdAt, since)).groupBy(sql`lower(${searchLogs.city})`)),
  ]);

  const advisorIds = [...new Set(outreach.map((o) => o.advisorUserId).filter((id): id is string => !!id))];
  const advisorNames = advisorIds.length
    ? new Map((await db.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, advisorIds))).map((u) => [u.id, u.name]))
    : new Map<string, string>();

  const byHospital = new Map<string, typeof agreements>();
  for (const a of agreements) byHospital.set(a.hospitalId!, [...(byHospital.get(a.hospitalId!) ?? []), a]);
  const outreachBy = new Map(outreach.map((o) => [o.hospitalId, o]));
  const termsBy = new Map(terms.map((t) => [t.hospitalId, t]));
  const [apt, lead, enquiry, doctor, search] = [appointmentCounts, leadCounts, enquiryCounts, doctorCounts, searchCounts].map(toMap);

  return hospitalRows.map((h) => {
    const agreement = currentAgreement(byHospital.get(h.id) ?? []);
    const state = agreementState(agreement);
    const track = outreachBy.get(h.id);
    const stage = stageOf(state, track?.stage);
    // a signed hospital needs no chasing
    const overdue = stage !== "signed" && isOverdue(track?.nextFollowUpAt, now);
    const requests = (apt.get(h.id) ?? 0) + (lead.get(h.id) ?? 0) + (enquiry.get(h.id) ?? 0);
    const doctors = doctor.get(h.id) ?? 0;
    return {
      id: h.id,
      name: h.name,
      city: h.city,
      origin: originLabel(h.source),
      stage,
      agreement: state,
      tier: state === "signed" ? agreement!.tierCode : null,
      domestic: termsBy.get(h.id)?.domestic ?? true,
      international: termsBy.get(h.id)?.international ?? true,
      advisorId: track?.advisorUserId ?? null,
      advisorName: track?.advisorUserId ? advisorNames.get(track.advisorUserId) ?? "Unknown" : null,
      lastContactAt: track?.lastContactAt?.toISOString() ?? null,
      nextFollowUpAt: track?.nextFollowUpAt?.toISOString() ?? null,
      overdue,
      inCrm: !!h.crmHospitalId,
      requests,
      doctors,
      rating: h.rating,
      priority: priorityScore({ requests, citySearches: search.get(h.city?.toLowerCase() ?? "") ?? 0, doctors, rating: h.rating, reviewCount: h.reviewCount, overdue }),
    };
  });
}

export type RowFilters = {
  q?: string;
  city?: string;
  origin?: string;
  stage?: string;
  agreement?: string;
  advisor?: string; // a user id, or "none"
  followUp?: boolean;
  notInCrm?: boolean;
  askedFor?: boolean;
};

export function filterRows(rows: OnboardingRow[], f: RowFilters): OnboardingRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) =>
    (!q || r.name.toLowerCase().includes(q) || r.city.toLowerCase().includes(q)) &&
    (!f.city || r.city === f.city) &&
    (!f.origin || r.origin === f.origin) &&
    (!f.stage || r.stage === f.stage) &&
    (!f.agreement || r.agreement === f.agreement) &&
    (!f.advisor || (f.advisor === "none" ? !r.advisorId : r.advisorId === f.advisor)) &&
    (!f.followUp || r.overdue) &&
    (!f.notInCrm || !r.inCrm) &&
    (!f.askedFor || r.requests > 0));
}

/** The advisor's queue order: overdue first, then the most wanted. Signed and declined hospitals need no chasing. */
export function queueOrder(rows: OnboardingRow[], now = new Date()): OnboardingRow[] {
  return rows
    .filter((r) => r.stage !== "signed" && (r.stage !== "declined" || isOverdue(r.nextFollowUpAt ? new Date(r.nextFollowUpAt) : null, now)))
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
}

const STAFF_WHO_CAN_ADVISE = ["owner", "admin", "admin_manager", "advisor"];

/** People a hospital can be assigned to. */
export async function loadAdvisors(db: Db): Promise<{ id: string; name: string }[]> {
  const rows = await db
    .select({ id: users.id, name: users.fullName })
    .from(users)
    .innerJoin(userRoleMap, eq(userRoleMap.userId, users.id))
    .innerJoin(roles, eq(roles.id, userRoleMap.roleId))
    .where(and(eq(users.isActive, true), inArray(roles.code, STAFF_WHO_CAN_ADVISE)));
  return [...new Map(rows.map((r) => [r.id, r])).values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Everything on one hospital's record. */
export async function loadHospitalRecord(db: Db, hospitalId: string) {
  const [hospital] = await db
    .select({ id: hospitals.id, name: hospitals.name, slug: hospitals.slug, city: hospitals.city, source: hospitals.source, phone: hospitals.phone, email: hospitals.email, website: hospitals.website, crmHospitalId: hospitals.crmHospitalId })
    .from(hospitals).where(eq(hospitals.id, hospitalId)).limit(1);
  if (!hospital) return null;

  const [agreements, [outreach], [terms], [crm], activities] = await Promise.all([
    db.select({ id: providerAgreements.id, status: providerAgreements.status, tierCode: providerAgreements.tierCode, agreementType: providerAgreements.agreementType }).from(providerAgreements).where(eq(providerAgreements.hospitalId, hospitalId)),
    db.select().from(hospitalOutreach).where(eq(hospitalOutreach.hospitalId, hospitalId)).limit(1),
    db.select().from(hospitalNetworkTerms).where(eq(hospitalNetworkTerms.hospitalId, hospitalId)).limit(1),
    db.select().from(hospitalCrmSync).where(eq(hospitalCrmSync.hospitalId, hospitalId)).limit(1),
    db.select({ id: hospitalOutreachActivities.id, kind: hospitalOutreachActivities.kind, note: hospitalOutreachActivities.note, createdAt: hospitalOutreachActivities.createdAt, by: users.fullName })
      .from(hospitalOutreachActivities)
      .leftJoin(users, eq(users.id, hospitalOutreachActivities.actorUserId))
      .where(eq(hospitalOutreachActivities.hospitalId, hospitalId))
      .orderBy(desc(hospitalOutreachActivities.createdAt))
      .limit(50),
  ]);

  const agreement = currentAgreement(agreements);
  const state = agreementState(agreement);
  // where the file is kept never leaves the server; the screen only needs to know there is one
  const { documentUrl, ...shownTerms } = terms ?? { documentUrl: null };
  return {
    hospital,
    agreement: agreement ? { ...agreement, state } : null,
    stage: stageOf(state, outreach?.stage),
    outreach: outreach ?? null,
    terms: terms ? { ...shownTerms, hasDocument: !!documentUrl } : null,
    storedTerms: terms ?? null,
    crm: crm ?? null,
    activities,
  };
}
