/** "Become a local partner" requests. Capture and review only; no commission handling yet. */
import { randomBytes } from "node:crypto";

import { and, count, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";

import { mtPartnerRequests } from "@/db/mt-schema";
import { AppError } from "@/lib/errors/app-error";
import { MT_COUNTRY_IDS, normaliseMtPhone } from "@/lib/medical-tourism/options";
import { decryptPhone as decrypt, encryptPhone as encrypt, hashPhone } from "@/lib/security/encryption";

import type { MtDb } from "./db";

const HOUR = 60 * 60 * 1000;
const MAX_PER_IP_PER_HOUR = 3;
export const PARTNER_CONSENT_VERSION = "mt-partner-1";
export const PARTNER_REQUEST_STATUSES = ["new", "contacted", "approved", "rejected"] as const;

export const partnerRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  organisation: z.string().trim().max(160).optional().transform((value) => value || undefined),
  countryId: z.enum(MT_COUNTRY_IDS),
  city: z.string().trim().min(1).max(80),
  languages: z.string().trim().min(1).max(160),
  phone: z.string().max(30).transform((value, ctx) => {
    const phone = normaliseMtPhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Enter an international number with country code" });
      return z.NEVER;
    }
    return phone;
  }),
  email: z.union([z.literal(""), z.email().max(200)]).optional().transform((value) => value || undefined),
  message: z.string().trim().max(1000).optional().transform((value) => value || undefined),
  consent: z.literal(true),
  /** hidden field that people never see; filled only by automated form fillers */
  website: z.string().max(200).optional(),
});

export type PartnerRequestInput = z.infer<typeof partnerRequestSchema>;

export async function createPartnerRequest(db: MtDb, input: PartnerRequestInput, ipHash: string, now = new Date()) {
  const ref = `EHLP-${randomBytes(4).toString("hex").toUpperCase()}`;
  if (input.website) return { ref, created: false };

  const phoneHash = hashPhone(input.phone);
  const [existing] = await db
    .select({ ref: mtPartnerRequests.ref })
    .from(mtPartnerRequests)
    .where(and(eq(mtPartnerRequests.phoneHash, phoneHash), gte(mtPartnerRequests.createdAt, new Date(now.getTime() - 24 * HOUR))))
    .limit(1);
  if (existing) return { ref: existing.ref, created: false };

  const [fromIp] = await db
    .select({ n: count() })
    .from(mtPartnerRequests)
    .where(and(eq(mtPartnerRequests.ipHash, ipHash), gte(mtPartnerRequests.createdAt, new Date(now.getTime() - HOUR))));
  if (fromIp.n >= MAX_PER_IP_PER_HOUR) {
    throw new AppError("RATE_LEAD_FLOOD", "Partner request limit reached", "Too many requests. Please try again later.", 429);
  }

  await db.insert(mtPartnerRequests).values({
    ref,
    nameEnc: encrypt(input.name),
    organisation: input.organisation ?? null,
    countryId: input.countryId,
    city: input.city,
    languages: input.languages,
    phoneEnc: encrypt(input.phone),
    phoneHash,
    emailEnc: input.email ? encrypt(input.email) : null,
    messageEnc: input.message ? encrypt(input.message) : null,
    ipHash,
    consentVersion: PARTNER_CONSENT_VERSION,
    consentAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return { ref, created: true };
}

/** For the admin screen; includes contact details, so the caller records the view. */
export async function listPartnerRequests(db: MtDb) {
  const rows = await db.select().from(mtPartnerRequests).orderBy(desc(mtPartnerRequests.createdAt)).limit(100);
  // listed field by field so the internal hashes are never returned
  return rows.map((row) => ({
    id: row.id,
    ref: row.ref,
    organisation: row.organisation,
    countryId: row.countryId,
    city: row.city,
    languages: row.languages,
    status: row.status,
    createdAt: row.createdAt,
    name: decrypt(row.nameEnc),
    phone: decrypt(row.phoneEnc),
    email: row.emailEnc ? decrypt(row.emailEnc) : null,
    message: row.messageEnc ? decrypt(row.messageEnc) : null,
  }));
}

export const partnerRequestUpdateSchema = z.object({ id: z.string().min(1).max(64), status: z.enum(PARTNER_REQUEST_STATUSES) });

export async function updatePartnerRequest(db: MtDb, update: z.infer<typeof partnerRequestUpdateSchema>, userId: string) {
  await db
    .update(mtPartnerRequests)
    .set({ status: update.status, reviewedByUserId: userId, updatedAt: new Date() })
    .where(eq(mtPartnerRequests.id, update.id));
}
