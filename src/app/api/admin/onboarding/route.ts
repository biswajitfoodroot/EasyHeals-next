/**
 * GET  /api/admin/onboarding               — hospital list with filters, 100 at a time (items 36, 38)
 *      ?view=mine                            the caller's queue, most urgent first
 *      ?view=funnel                          hospitals per stage by city and origin, and demand gaps (item 42)
 *      ?format=csv                           the filtered list as a file
 * POST /api/admin/onboarding               — assign an advisor or set a stage for several hospitals
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { buildDemandReport, loadDemandCounts } from "@/lib/demand-report";
import { withErrorHandler } from "@/lib/errors/app-error";
import { loadLandingIndex } from "@/lib/landing";
import { onboardingAccess } from "@/lib/onboarding/access";
import { updateOutreach } from "@/lib/onboarding/actions";
import { SORTS, filterRows, loadAdvisors, loadOnboardingRows, queueOrder, sortRows, type OnboardingRow } from "@/lib/onboarding/data";
import { AGREEMENT_LABEL, STAGE_LABEL, funnel } from "@/lib/onboarding/rules";

const PAGE = 100;

// a cell that starts like a formula is quoted so a spreadsheet never runs it
const cell = (value: string | number) => `"${String(value).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;

function csv(rows: OnboardingRow[]): string {
  const head = ["Hospital", "City", "Origin", "Stage", "Agreement", "Tier", "Advisor", "Last contact", "Next follow-up", "In CRM", "Requests (90 days)", "Last request"];
  const lines = rows.map((r) => [r.name, r.city, r.origin, STAGE_LABEL[r.stage], AGREEMENT_LABEL[r.agreement], r.tier ?? "", r.advisorName ?? "", r.lastContactAt?.slice(0, 10) ?? "", r.nextFollowUpAt?.slice(0, 10) ?? "", r.inCrm ? "yes" : "no", r.requests, r.lastRequestAt?.slice(0, 10) ?? ""]);
  return [head, ...lines].map((line) => line.map(cell).join(",")).join("\n");
}

export const GET = withErrorHandler(async (req: NextRequest) => {
  const access = await onboardingAccess(req);
  if (access instanceof NextResponse) return access;
  const params = new URL(req.url).searchParams;
  const view = params.get("view") ?? "list";

  const all = await loadOnboardingRows(db);
  const visible = access.seesAll ? all : all.filter((r) => r.advisorId === access.auth.userId);

  if (view === "funnel") {
    if (!access.seesAll) return NextResponse.json({ error: "Forbidden", code: "RBAC_FORBIDDEN" }, { status: 403 });
    const [{ current, previous }, landing] = await Promise.all([loadDemandCounts(db), loadLandingIndex(db)]);
    const gaps = buildDemandReport(current, previous, landing).filter((r) => r.status === "gap" || r.status === "no-network").slice(0, 30);
    const askedFor = visible.filter((r) => r.stage !== "signed" && r.requests > 0).sort((a, b) => b.requests - a.requests).slice(0, 15);
    return NextResponse.json({ byCity: funnel(visible, (r) => r.city), byOrigin: funnel(visible, (r) => r.origin), gaps, askedFor });
  }

  const filtered = filterRows(visible, {
    q: params.get("q") ?? undefined,
    city: params.get("city") ?? undefined,
    origin: params.get("origin") ?? undefined,
    stage: params.get("stage") ?? undefined,
    agreement: params.get("agreement") ?? undefined,
    advisor: params.get("advisor") ?? undefined,
    followUp: params.get("followUp") === "1",
    notInCrm: params.get("notInCrm") === "1",
    askedFor: params.get("askedFor") === "1",
    awaitingApproval: params.get("awaitingApproval") === "1",
    requestedDays: Math.max(0, Number(params.get("requestedDays")) || 0),
  });
  const sort = SORTS.find((s) => s === params.get("sort"));
  const ordered = view === "mine"
    ? queueOrder(filtered.filter((r) => r.advisorId === access.auth.userId))
    : sortRows(filtered, sort);

  if (params.get("format") === "csv") {
    return new NextResponse(csv(ordered), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="hospital-onboarding.csv"' },
    });
  }

  const offset = Math.max(0, Number(params.get("offset")) || 0);
  return NextResponse.json({
    data: ordered.slice(offset, offset + PAGE),
    hasMore: ordered.length > offset + PAGE,
    total: ordered.length,
    // filter choices come from the whole list, not just this page
    cities: [...new Set(visible.map((r) => r.city))].sort(),
    origins: [...new Set(visible.map((r) => r.origin))].sort(),
    advisors: access.seesAll ? await loadAdvisors(db) : [],
    me: { seesAll: access.seesAll, role: access.auth.role },
  });
});

const bulkSchema = z.object({
  hospitalIds: z.array(z.string().min(1).max(64)).min(1).max(100),
  advisorUserId: z.string().max(64).nullable().optional(),
  // "declined" needs a reason and a date, so it is set on one hospital at a time
  stage: z.enum(["listed", "contacted", "in_discussion"]).optional(),
}).refine((v) => v.advisorUserId !== undefined || v.stage, "Choose an advisor or a stage");

export const POST = withErrorHandler(async (req: NextRequest) => {
  const access = await onboardingAccess(req);
  if (access instanceof NextResponse) return access;
  if (!access.seesAll) return NextResponse.json({ error: "Forbidden", code: "RBAC_FORBIDDEN" }, { status: 403 });

  const parsed = bulkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  const { hospitalIds, advisorUserId, stage } = parsed.data;
  if (advisorUserId && !(await loadAdvisors(db)).some((a) => a.id === advisorUserId)) {
    return NextResponse.json({ error: "That person cannot be an advisor" }, { status: 400 });
  }

  for (const id of hospitalIds) await updateOutreach(db, id, { advisorUserId, stage }, access.auth.userId);
  await writeAuditLog({ actorUserId: access.auth.userId, action: "hospital_outreach_bulk", entityType: "hospital", changes: { hospitals: hospitalIds.length, advisorUserId, stage } });
  return NextResponse.json({ ok: true, updated: hospitalIds.length });
});
