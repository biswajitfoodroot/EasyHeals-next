/**
 * GET /api/admin/benefit-labels — current overrides
 * PUT /api/admin/benefit-labels — { labels: { hi: { benefitBooking: "..." } } } replaces them (owner and admin; audited)
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { loadBenefitLabels, saveBenefitLabels } from "@/lib/benefit-labels";
import { withErrorHandler } from "@/lib/errors/app-error";
import { ensureRole } from "@/lib/rbac";

const bodySchema = z.object({ labels: z.record(z.string().max(5), z.record(z.string().max(32), z.string().max(200))) });

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;
  return NextResponse.json({ labels: await loadBenefitLabels() });
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const labels = await saveBenefitLabels(parsed.data.labels, auth.userId);
  await writeAuditLog({
    actorUserId: auth.userId,
    action: "benefit_labels_updated",
    entityType: "system_config",
    ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    changes: { languages: Object.keys(labels) },
  });
  return NextResponse.json({ ok: true, labels });
});
