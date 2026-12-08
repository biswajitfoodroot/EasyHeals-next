/**
 * GET /api/hospitals/:id/delete-preview — everything linked to a hospital, with the choices for each
 * kind, for the delete popup (owner and admin only). Read only.
 */
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { hospitals } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { previewHospitalDelete } from "@/lib/hospital-delete";
import { ensureRole } from "@/lib/rbac";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const { id } = await params;
  const [hospital] = await db.select({ id: hospitals.id, name: hospitals.name }).from(hospitals).where(eq(hospitals.id, id)).limit(1);
  if (!hospital) return NextResponse.json({ error: "Hospital not found" }, { status: 404 });

  return NextResponse.json({ name: hospital.name, ...(await previewHospitalDelete(db, id)) });
}
