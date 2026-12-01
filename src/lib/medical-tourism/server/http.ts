/** Shared request handling for the medical tourism APIs. */
import { createHash } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";

import { getAuthContext, type AuthContext, type RoleCode } from "@/lib/auth";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { AppError } from "@/lib/errors/app-error";
import { phiRedact } from "@/lib/security/phi-redactor";

/** Roles that can open the /admin area and may work on medical tourism. */
export const MT_STAFF_ROLES: RoleCode[] = ["owner", "admin", "admin_manager", "advisor"];
/** Roles that may change what patients see: hospitals, prices, partners, templates. */
export const MT_MANAGER_ROLES: RoleCode[] = ["owner", "admin", "admin_manager"];

export const clientIp = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

export const hashIp = (ip: string) => createHash("sha256").update(ip).digest("hex").slice(0, 24);

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.userMessage, code: error.code }, { status: error.statusCode });
  }
  // never log request contents: they hold patient details
  console.error("[medical-tourism] request failed:", phiRedact(error instanceof Error ? error.message : "unknown error"));
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "SYS_UNHANDLED" }, { status: 500 });
}

export async function readBody<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.output<S>> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join(".") || "request"}: ${issue.message}`).join("; ");
    throw new AppError("VALIDATION_ERROR", message, message, 400);
  }
  return parsed.data;
}

/** Public POST: only while the module is switched on, and only from our own pages. */
export async function publicPost<S extends z.ZodType>(
  req: NextRequest,
  schema: S,
  handle: (input: z.output<S>, ipHash: string) => Promise<unknown>,
): Promise<NextResponse> {
  try {
    if (!(await isFeatureEnabled("medical_tourism"))) return NextResponse.json({ error: "Not available" }, { status: 404 });
    const origin = req.headers.get("origin");
    if (origin && new URL(origin).host !== req.headers.get("host")) {
      return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }
    const input = await readBody(req, schema);
    return NextResponse.json({ data: await handle(input, hashIp(clientIp(req))) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Staff request: signed in, TOTP done where required, and in an allowed role. */
export async function staffRequest(
  req: NextRequest,
  roles: RoleCode[],
  handle: (auth: AuthContext) => Promise<unknown>,
): Promise<NextResponse> {
  try {
    const auth = await getAuthContext(req);
    if (!auth) return NextResponse.json({ error: "Unauthorized", code: "AUTH_REQUIRED" }, { status: 401 });
    if (!roles.includes(auth.role)) return NextResponse.json({ error: "Forbidden", code: "RBAC_FORBIDDEN" }, { status: 403 });
    const result = await handle(auth);
    return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
