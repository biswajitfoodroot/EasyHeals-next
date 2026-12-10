/**
 * Writing to the onboarding pipeline: assignment, activity and stage (item 37),
 * the agreed terms and sending the agreement (items 39 and 43).
 */
import { eq } from "drizzle-orm";

import { hospitalNetworkTerms, hospitalOutreach, hospitalOutreachActivities } from "@/db/onboarding-schema";
import { agreementEvents, hospitals, providerAgreements } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { currentAgreement, missingForSigning, type ActivityKind, type OutreachStage } from "@/lib/onboarding/rules";

type Db = typeof AppDb;

export class OnboardingError extends Error {}

/** Shows a hospital's own sign-up to patients, or turns it down. Only a waiting one can be decided. */
export async function decideRegistration(db: Db, hospitalId: string, decision: "approve" | "reject", now = new Date()): Promise<void> {
  const [held] = await db.select({ isActive: hospitals.isActive, regStatus: hospitals.regStatus, source: hospitals.source }).from(hospitals).where(eq(hospitals.id, hospitalId)).limit(1);
  if (!held || held.isActive || held.regStatus !== "pending" || held.source !== "self_reg") {
    throw new OnboardingError("This hospital is not waiting for approval");
  }
  const approved = decision === "approve";
  await db.update(hospitals).set({ isActive: approved, regStatus: approved ? "active" : "rejected", updatedAt: now }).where(eq(hospitals.id, hospitalId));
}

export type OutreachChange = {
  stage?: OutreachStage;
  advisorUserId?: string | null;
  nextFollowUpAt?: Date | null;
  declinedReason?: string | null;
  activity?: { kind: ActivityKind; note: string };
};

export async function updateOutreach(db: Db, hospitalId: string, change: OutreachChange, actorId: string, now = new Date()): Promise<void> {
  const [held] = await db.select().from(hospitalOutreach).where(eq(hospitalOutreach.hospitalId, hospitalId)).limit(1);

  if (change.stage === "declined") {
    if (!(change.declinedReason ?? held?.declinedReason)?.trim()) throw new OnboardingError("Say why the hospital declined");
    if (!(change.nextFollowUpAt ?? held?.nextFollowUpAt)) throw new OnboardingError("Choose a date to try again");
  }

  // a call, email or meeting is a contact: it moves the date and takes a listed hospital to "contacted"
  const contacted = !!change.activity && change.activity.kind !== "note";
  let stage = change.stage ?? held?.stage ?? "listed";
  if (!change.stage && contacted && stage === "listed") stage = "contacted";

  const values = {
    stage,
    advisorUserId: change.advisorUserId !== undefined ? change.advisorUserId : held?.advisorUserId ?? null,
    nextFollowUpAt: change.nextFollowUpAt !== undefined ? change.nextFollowUpAt : held?.nextFollowUpAt ?? null,
    declinedReason: stage === "declined" ? (change.declinedReason ?? held?.declinedReason ?? null) : null,
    lastContactAt: contacted ? now : held?.lastContactAt ?? null,
    updatedBy: actorId,
    updatedAt: now,
  };
  await db.insert(hospitalOutreach).values({ hospitalId, ...values }).onConflictDoUpdate({ target: hospitalOutreach.hospitalId, set: values });

  if (change.activity) {
    await db.insert(hospitalOutreachActivities).values({ hospitalId, kind: change.activity.kind, note: change.activity.note, actorUserId: actorId, createdAt: now });
  }
}

export type TermsInput = {
  domestic: boolean;
  international: boolean;
  domesticPercent: number | null;
  internationalPercent: number | null;
  services: string | null;
  deskContact: string | null;
  answerHours: string | null;
  patientPromises: string | null;
  validFrom: string | null;
  validUntil: string | null;
};

export async function saveTerms(db: Db, hospitalId: string, input: TermsInput, actorId: string, now = new Date()): Promise<void> {
  const values = { ...input, updatedBy: actorId, updatedAt: now };
  await db.insert(hospitalNetworkTerms).values({ hospitalId, ...values }).onConflictDoUpdate({ target: hospitalNetworkTerms.hospitalId, set: values });
}

export async function saveSignedDocument(db: Db, hospitalId: string, document: { url: string; name: string; type: string }, actorId: string, now = new Date()): Promise<void> {
  const values = { documentUrl: document.url, documentName: document.name, documentType: document.type, documentUploadedAt: now, updatedBy: actorId, updatedAt: now };
  await db.insert(hospitalNetworkTerms).values({ hospitalId, ...values }).onConflictDoUpdate({ target: hospitalNetworkTerms.hospitalId, set: values });
}

/** What still stops this hospital being signed. Used wherever an agreement can become "accepted". */
export async function signingBlockers(db: Db, hospitalId: string): Promise<string[]> {
  const [terms] = await db.select().from(hospitalNetworkTerms).where(eq(hospitalNetworkTerms.hospitalId, hospitalId)).limit(1);
  return missingForSigning(terms);
}

/**
 * Sends the agreement to the hospital to accept online. It becomes a network hospital only when
 * the hospital accepts; the checklist and signed document must be complete first.
 */
export async function sendAgreement(db: Db, hospitalId: string, tierCode: "basic" | "partner" | "premium", actorId: string, now = new Date()): Promise<string> {
  const missing = await signingBlockers(db, hospitalId);
  if (missing.length) throw new OnboardingError(`Still needed: ${missing.join(", ")}`);
  const [terms] = await db.select().from(hospitalNetworkTerms).where(eq(hospitalNetworkTerms.hospitalId, hospitalId)).limit(1);

  const agreements = await db
    .select({ id: providerAgreements.id, status: providerAgreements.status, tierCode: providerAgreements.tierCode })
    .from(providerAgreements).where(eq(providerAgreements.hospitalId, hospitalId));
  const held = currentAgreement(agreements);
  if (held?.status === "accepted" && held.tierCode) throw new OnboardingError("This hospital has already signed");

  const values = {
    status: "published",
    tierCode,
    agreementType: terms!.domestic ? "network_partnership" : "destination_only",
    publishedAt: now,
    expiresAt: terms!.validUntil ? new Date(`${terms!.validUntil}T23:59:59Z`) : null,
    updatedAt: now,
  };
  let agreementId = held?.id;
  if (agreementId) {
    await db.update(providerAgreements).set(values).where(eq(providerAgreements.id, agreementId));
  } else {
    const [created] = await db.insert(providerAgreements).values({ hospitalId, entityType: "hospital", createdBy: actorId, ...values }).returning({ id: providerAgreements.id });
    agreementId = created!.id;
  }
  await db.insert(agreementEvents).values({ agreementId, eventType: "published", actorId, actorType: "operator", note: "Sent to the hospital from onboarding." });
  return agreementId;
}
