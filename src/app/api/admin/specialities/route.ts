/**
 * GET /api/admin/specialities — the approval screen's data (owner and admin only)
 * PUT /api/admin/specialities — save chosen specialities: { assignments: [{ id, specialityId | null }] }
 *
 * Which main speciality each treatment, procedure and test belongs to (action register F1–F3).
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import draft from "@/data/speciality-mapping-draft.json";
import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { withErrorHandler } from "@/lib/errors/app-error";
import { ensureRole } from "@/lib/rbac";
import { loadSpecialityMap, saveSpecialityMap } from "@/lib/speciality-map";

const saveSchema = z.object({
  assignments: z.array(z.object({ id: z.string().min(1).max(64), specialityId: z.string().min(1).max(64).nullable() })).min(1).max(400),
});

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  return NextResponse.json(await loadSpecialityMap(db, draft as { slug: string; speciality: string | null }[]));
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const parsed = saveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose at least one item to save" }, { status: 400 });

  try {
    const result = await saveSpecialityMap(db, parsed.data.assignments);
    await writeAuditLog({
      actorUserId: auth.userId,
      action: "speciality_map_saved",
      entityType: "taxonomy",
      changes: { items: result.saved },
    });
    return NextResponse.json({ ok: true, saved: result.saved });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save" }, { status: 400 });
  }
});
