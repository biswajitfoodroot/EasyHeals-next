/**
 * Editable wording for the four network benefit chips (plan item 33). The approved English and translated
 * texts stay in the translation files; an owner or admin can override a chip for one language here, and an
 * empty value falls back to the translation. Stored as one JSON value in system_config.
 */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { systemConfig } from "@/db/schema";
import { sanitizeBenefitLabels, type BenefitLabels } from "@/lib/benefit-label-rules";

export { BENEFIT_KEYS, MAX_LABEL_LENGTH, sanitizeBenefitLabels } from "@/lib/benefit-label-rules";
export type { BenefitKey, BenefitLabels } from "@/lib/benefit-label-rules";

export const BENEFIT_LABELS_CONFIG_KEY = "network_benefit_labels";

export async function loadBenefitLabels(): Promise<BenefitLabels> {
  try {
    const rows = await db.select({ value: systemConfig.value }).from(systemConfig).where(eq(systemConfig.key, BENEFIT_LABELS_CONFIG_KEY)).limit(1);
    return rows[0] ? sanitizeBenefitLabels(JSON.parse(rows[0].value)) : {};
  } catch {
    return {};
  }
}

export async function saveBenefitLabels(labels: BenefitLabels, userId: string): Promise<BenefitLabels> {
  const clean = sanitizeBenefitLabels(labels);
  const value = JSON.stringify(clean);
  await db
    .insert(systemConfig)
    .values({ key: BENEFIT_LABELS_CONFIG_KEY, value, category: "content", description: "Overrides for the network benefit chip wording, by language", updatedBy: userId })
    .onConflictDoUpdate({ target: systemConfig.key, set: { value, updatedBy: userId, updatedAt: new Date() } });
  return clean;
}
