/**
 * The signed agreement paper (item 39). Kept in private storage; only staff who may work on the
 * hospital can upload or open it, and its storage address is never sent to the browser.
 */
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { hospitalNetworkTerms } from "@/db/onboarding-schema";
import { writeAuditLog } from "@/lib/audit";
import { withErrorHandler } from "@/lib/errors/app-error";
import { onboardingAccess, refuseUnlessTheirs } from "@/lib/onboarding/access";
import { saveSignedDocument } from "@/lib/onboarding/actions";
import { loadHospitalRecord } from "@/lib/onboarding/data";
import { blobFetch, blobPut } from "@/lib/storage/blob";

type Ctx = { params: Promise<{ hospitalId: string }> };

const MAX_BYTES = 4 * 1024 * 1024; // the platform refuses larger uploads
const TYPES: Record<string, { ext: string; magic: number[] }> = {
  "application/pdf": { ext: "pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  "image/jpeg": { ext: "jpg", magic: [0xff, 0xd8, 0xff] },
  "image/png": { ext: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
};

export const POST = withErrorHandler(async (req: NextRequest, { params }: Ctx) => {
  const access = await onboardingAccess(req);
  if (access instanceof NextResponse) return access;
  const { hospitalId } = await params;
  const refused = await refuseUnlessTheirs(access, hospitalId);
  if (refused) return refused;
  if (!(await loadHospitalRecord(db, hospitalId))) return NextResponse.json({ error: "Hospital not found" }, { status: 404 });

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
  const kind = TYPES[file.type];
  if (!kind) return NextResponse.json({ error: "Upload a PDF, JPG or PNG" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file must be 4 MB or smaller" }, { status: 400 });
  const head = new Uint8Array(await file.slice(0, kind.magic.length).arrayBuffer());
  if (!kind.magic.every((byte, i) => head[i] === byte)) return NextResponse.json({ error: "The file does not look like a PDF, JPG or PNG" }, { status: 400 });

  const stored = await blobPut(`hospital-agreements/${hospitalId}/${crypto.randomUUID()}.${kind.ext}`, file, { contentType: file.type });
  const name = file.name.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 100) || `agreement.${kind.ext}`;
  await saveSignedDocument(db, hospitalId, { url: stored.url, name, type: file.type }, access.auth.userId);
  await writeAuditLog({ actorUserId: access.auth.userId, action: "hospital_agreement_document_uploaded", entityType: "hospital", entityId: hospitalId });
  return NextResponse.json({ ok: true, name });
});

export const GET = withErrorHandler(async (req: NextRequest, { params }: Ctx) => {
  const access = await onboardingAccess(req);
  if (access instanceof NextResponse) return access;
  const { hospitalId } = await params;
  const refused = await refuseUnlessTheirs(access, hospitalId);
  if (refused) return refused;

  const [terms] = await db.select().from(hospitalNetworkTerms).where(eq(hospitalNetworkTerms.hospitalId, hospitalId)).limit(1);
  if (!terms?.documentUrl) return NextResponse.json({ error: "No document uploaded" }, { status: 404 });
  const bytes = await blobFetch(terms.documentUrl);
  await writeAuditLog({ actorUserId: access.auth.userId, action: "hospital_agreement_document_opened", entityType: "hospital", entityId: hospitalId });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": terms.documentType ?? "application/octet-stream",
      "Content-Disposition": `attachment; filename="${terms.documentName ?? "agreement"}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
