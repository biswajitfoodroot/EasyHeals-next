import { NextRequest, NextResponse } from "next/server";

import { db } from "@/db/client";
import { mtEnquiryFiles } from "@/db/mt-schema";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { normaliseMtPhone } from "@/lib/medical-tourism/options";
import { unclaimedFileCount } from "@/lib/medical-tourism/server/enquiry-files";
import { errorResponse } from "@/lib/medical-tourism/server/http";
import { checkVerifyToken } from "@/lib/medical-tourism/server/phone-verify";
import { MT_PHONE_CODE_REQUIRED } from "@/lib/medical-tourism/verification";
import { MT_UPLOAD_MAX_BYTES, MT_UPLOAD_MAX_FILES, safeUploadName, sniffUpload } from "@/lib/medical-tourism/uploads";
import { hashPhone } from "@/lib/security/encryption";
import { rateLimitResponse } from "@/lib/security/rate-limit";
import { blobPut } from "@/lib/storage/blob";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Attach a prescription or report (PDF, JPG, PNG, WebP, up to 5 MB, 3 files). Only a number whose WhatsApp
 * code was confirmed can upload; the file's type is read from its bytes, and it is kept private.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await isFeatureEnabled("medical_tourism"))) return fail("Not available", 404);
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) return fail("Not allowed", 403);
    const limited = await rateLimitResponse(req, "mt_upload", 12, 600);
    if (limited) return limited;

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    const phone = normaliseMtPhone(String(form?.get("phone") ?? ""));
    if (!form || !(file instanceof File) || !phone) return fail("Choose a file to attach.", 400);

    const phoneHash = hashPhone(phone);
    if (MT_PHONE_CODE_REQUIRED && !checkVerifyToken(String(form.get("token") ?? ""), phoneHash)) return fail("Please confirm your WhatsApp number first.", 401);
    if (file.size === 0 || file.size > MT_UPLOAD_MAX_BYTES) return fail("Each file can be up to 5 MB.", 413);
    if ((await unclaimedFileCount(db, phoneHash)) >= MT_UPLOAD_MAX_FILES) return fail(`You can attach up to ${MT_UPLOAD_MAX_FILES} files.`, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffUpload(bytes);
    if (!kind) return fail("Please attach a PDF, JPG, PNG or WebP file.", 415);

    const id = crypto.randomUUID();
    const filename = safeUploadName(file.name, kind.ext);
    const stored = await blobPut(`mt-enquiry-files/${id}.${kind.ext}`, new Blob([bytes], { type: kind.mime }), { contentType: kind.mime });
    await db.insert(mtEnquiryFiles).values({ id, phoneHash, pathname: stored.pathname, url: stored.url, filename, mimeType: kind.mime, sizeBytes: bytes.length });
    return NextResponse.json({ data: { id, name: filename, size: bytes.length } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
