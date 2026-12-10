/**
 * GET   /api/admin/onboarding/:hospitalId — one hospital's record (items 37, 39, 41, 43)
 * PATCH /api/admin/onboarding/:hospitalId — one of:
 *   { outreach: {...} }                stage, advisor, follow-up date, a call or note
 *   { terms: {...} }                   the agreed terms, including India / international scope
 *   { send: { tierCode } }             send the agreement to the hospital (owner, admin)
 *   { registration: "approve" | "reject" }  a hospital's own sign-up (owner, admin)
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { withErrorHandler } from "@/lib/errors/app-error";
import { refreshNetworkPages } from "@/lib/network-refresh";
import { onboardingAccess, refuseUnlessTheirs } from "@/lib/onboarding/access";
import { OnboardingError, decideRegistration, saveTerms, sendAgreement, updateOutreach } from "@/lib/onboarding/actions";
import { loadAdvisors, loadHospitalRecord } from "@/lib/onboarding/data";
import { ACTIVITY_KINDS, OUTREACH_STAGES, missingForSigning } from "@/lib/onboarding/rules";

type Ctx = { params: Promise<{ hospitalId: string }> };

export const GET = withErrorHandler(async (req: NextRequest, { params }: Ctx) => {
  const access = await onboardingAccess(req);
  if (access instanceof NextResponse) return access;
  const { hospitalId } = await params;
  const refused = await refuseUnlessTheirs(access, hospitalId);
  if (refused) return refused;

  const record = await loadHospitalRecord(db, hospitalId);
  if (!record) return NextResponse.json({ error: "Hospital not found" }, { status: 404 });
  const { storedTerms, ...shown } = record;
  return NextResponse.json({
    ...shown,
    missing: missingForSigning(storedTerms),
    advisors: access.seesAll ? await loadAdvisors(db) : [],
    me: { seesAll: access.seesAll, role: access.auth.role },
  });
});

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null);
const percent = z.number().min(0).max(100).nullable();

const schema = z.union([
  z.object({
    outreach: z.object({
      stage: z.enum(OUTREACH_STAGES).optional(),
      advisorUserId: z.string().max(64).nullable().optional(),
      nextFollowUp: date.nullable().optional(),
      declinedReason: z.string().trim().max(500).optional(),
      activity: z.object({ kind: z.enum(ACTIVITY_KINDS), note: z.string().trim().min(1, "Write a short note").max(1000) }).optional(),
    }),
  }),
  z.object({
    terms: z.object({
      domestic: z.boolean(),
      international: z.boolean(),
      domesticPercent: percent,
      internationalPercent: percent,
      services: text(2000),
      deskContact: text(300),
      answerHours: text(200),
      patientPromises: text(2000),
      validFrom: date.nullable(),
      validUntil: date.nullable(),
    }),
  }),
  z.object({ send: z.object({ tierCode: z.enum(["basic", "partner", "premium"]) }) }),
  z.object({ registration: z.enum(["approve", "reject"]) }),
]);

export const PATCH = withErrorHandler(async (req: NextRequest, { params }: Ctx) => {
  const access = await onboardingAccess(req);
  if (access instanceof NextResponse) return access;
  const { hospitalId } = await params;
  const refused = await refuseUnlessTheirs(access, hospitalId);
  if (refused) return refused;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the fields and try again" }, { status: 400 });
  if (!(await loadHospitalRecord(db, hospitalId))) return NextResponse.json({ error: "Hospital not found" }, { status: 404 });

  const actor = access.auth.userId;
  const body = parsed.data;
  try {
    if ("outreach" in body) {
      const { nextFollowUp, advisorUserId, ...rest } = body.outreach;
      if (advisorUserId !== undefined) {
        if (!access.seesAll) return NextResponse.json({ error: "Only a manager can change the advisor" }, { status: 403 });
        if (advisorUserId && !(await loadAdvisors(db)).some((a) => a.id === advisorUserId)) return NextResponse.json({ error: "That person cannot be an advisor" }, { status: 400 });
      }
      await updateOutreach(db, hospitalId, {
        ...rest,
        advisorUserId,
        ...(nextFollowUp !== undefined ? { nextFollowUpAt: nextFollowUp ? new Date(`${nextFollowUp}T12:00:00Z`) : null } : {}),
      }, actor);
      // the note itself stays out of the audit log
      await writeAuditLog({ actorUserId: actor, action: "hospital_outreach_updated", entityType: "hospital", entityId: hospitalId, changes: { stage: rest.stage, advisorUserId, nextFollowUp, activity: rest.activity?.kind } });
    } else if ("terms" in body) {
      await saveTerms(db, hospitalId, body.terms, actor);
      await writeAuditLog({ actorUserId: actor, action: "hospital_terms_saved", entityType: "hospital", entityId: hospitalId, changes: { domestic: body.terms.domestic, international: body.terms.international, domesticPercent: body.terms.domesticPercent, internationalPercent: body.terms.internationalPercent } });
      refreshNetworkPages(); // the scope decides which lists show the hospital
    } else if ("registration" in body) {
      if (!["owner", "admin"].includes(access.auth.role)) return NextResponse.json({ error: "Only the owner or an admin can approve a registration" }, { status: 403 });
      await decideRegistration(db, hospitalId, body.registration);
      await writeAuditLog({ actorUserId: actor, action: `hospital_registration_${body.registration}`, entityType: "hospital", entityId: hospitalId });
      refreshNetworkPages();
    } else {
      if (!["owner", "admin"].includes(access.auth.role)) return NextResponse.json({ error: "Only the owner or an admin can send an agreement" }, { status: 403 });
      const agreementId = await sendAgreement(db, hospitalId, body.send.tierCode, actor);
      await writeAuditLog({ actorUserId: actor, action: "hospital_agreement_sent", entityType: "hospital", entityId: hospitalId, changes: { agreementId, tierCode: body.send.tierCode } });
    }
  } catch (error) {
    if (error instanceof OnboardingError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
  return NextResponse.json({ ok: true });
});
