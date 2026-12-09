/**
 * GET  /api/admin/seo-keywords?status=suggested|approved|rejected&offset=N — one page of phrases (max 100)
 * POST /api/admin/seo-keywords — { action: "collect" } gathers new suggestions;
 *      { action: "approve" | "reject" | "undo", ids: [...] } or { action: "edit", id, phrase, usedIn? } decides them
 *
 * The SEO keyword review screen (plan item 15). Owner and admin only; every decision is written to the audit log.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { writeAuditLog } from "@/lib/audit";
import { requireAuth } from "@/lib/auth";
import { withErrorHandler } from "@/lib/errors/app-error";
import { loadLandingIndex } from "@/lib/landing";
import { ensureRole } from "@/lib/rbac";
import { buildSuggestions, decide, listKeywords, loadDemand, saveSuggestions, USED_IN } from "@/lib/seo-keyword-review";

const querySchema = z.object({ status: z.enum(["suggested", "approved", "rejected"]).optional(), offset: z.coerce.number().int().min(0).default(0) });

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("collect") }),
  z.object({ action: z.enum(["approve", "reject", "undo"]), ids: z.array(z.string().min(1).max(64)).min(1).max(100) }),
  z.object({ action: z.literal("edit"), id: z.string().min(1).max(64), phrase: z.string().min(1).max(120), usedIn: z.enum(USED_IN).optional() }),
]);

export const GET = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const parsed = querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { items, hasMore } = await listKeywords(db, parsed.data.status, 100, parsed.data.offset);
  return NextResponse.json({ data: items, hasMore });
});

export const POST = withErrorHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const forbidden = ensureRole(auth.role, ["owner", "admin"]);
  if (forbidden) return forbidden;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const body = parsed.data;
  const ipAddress = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  if (body.action === "collect") {
    const [landing, demand] = await Promise.all([loadLandingIndex(db), loadDemand(db)]);
    const added = await saveSuggestions(db, buildSuggestions(landing, demand));
    await writeAuditLog({ actorUserId: auth.userId, action: "seo_keywords_collected", entityType: "seo_keywords", ipAddress, changes: { added } });
    return NextResponse.json({ ok: true, added });
  }

  const result = await decide(db, body, auth.userId);
  await writeAuditLog({
    actorUserId: auth.userId,
    action: `seo_keywords_${body.action}`,
    entityType: "seo_keywords",
    entityId: body.action === "edit" ? body.id : undefined,
    ipAddress,
    changes: body.action === "edit" ? { phrase: body.phrase, usedIn: body.usedIn, changed: result.changed } : { ids: body.ids, changed: result.changed, skipped: result.skipped },
  });
  return NextResponse.json({ ok: true, ...result });
});
