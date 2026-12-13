/**
 * POST /api/admin/insights/sync { days }: pull Google figures now (owner/admin).
 * days = 3 for a refresh, up to 90 for a backfill. Audit-logged.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { withErrorHandler } from "@/lib/errors/app-error";
import { runInsightsSync } from "@/lib/insights/sync";
import { ensureRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const bodySchema = z.object({ days: z.number().int().min(1).max(90).default(3) });

export const POST = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof Response) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "days must be 1 to 90" }, { status: 400 });

  const results = await runInsightsSync(db, { days: parsed.data.days });
  await writeAuditLog({
    actorUserId: auth.userId,
    action: "admin.insights.sync",
    entityType: "insights",
    changes: { days: parsed.data.days, results: results.map((r) => ({ source: r.source, status: r.status, rows: r.rows })) },
  });
  return NextResponse.json({ results });
});
