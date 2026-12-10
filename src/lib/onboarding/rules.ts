/**
 * The rules of the hospital onboarding pipeline (plan items 36-39, 42). Plain functions and
 * constants only, so the screen and the server decide things the same way.
 */

export const STAGES = ["listed", "contacted", "in_discussion", "agreement_sent", "signed", "declined", "ended"] as const;
export type Stage = (typeof STAGES)[number];

/** The stages an advisor sets by hand; the rest come from the agreement itself, so "signed" is never typed in. */
export const OUTREACH_STAGES = ["listed", "contacted", "in_discussion", "declined"] as const;
export type OutreachStage = (typeof OUTREACH_STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  listed: "Listed",
  contacted: "Contacted",
  in_discussion: "In discussion",
  agreement_sent: "Agreement sent",
  signed: "Signed (network)",
  declined: "Declined",
  ended: "Ended",
};

export const ACTIVITY_KINDS = ["call", "email", "meeting", "note"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export type AgreementState = "none" | "draft" | "sent" | "signed" | "expired" | "ended";

export const AGREEMENT_LABEL: Record<AgreementState, string> = {
  none: "None",
  draft: "Draft",
  sent: "Sent",
  signed: "Signed",
  expired: "Expired",
  ended: "Ended",
};

type AgreementLike = { status: string; tierCode: string | null };

/** The one agreement that describes a hospital: signed beats sent beats draft beats anything over. */
export function currentAgreement<T extends AgreementLike>(agreements: T[]): T | null {
  const rank = (a: T) => (a.status === "accepted" && a.tierCode ? 0 : a.status === "published" ? 1 : a.status === "draft" ? 2 : 3);
  return [...agreements].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export function agreementState(agreement: AgreementLike | null): AgreementState {
  if (!agreement) return "none";
  if (agreement.status === "accepted") return agreement.tierCode ? "signed" : "draft";
  if (agreement.status === "published") return "sent";
  if (agreement.status === "draft") return "draft";
  if (agreement.status === "expired") return "expired";
  return "ended";
}

export function stageOf(agreement: AgreementState, outreachStage: string | null | undefined): Stage {
  if (agreement === "signed") return "signed";
  if (agreement === "sent") return "agreement_sent";
  const manual = (OUTREACH_STAGES as readonly string[]).includes(outreachStage ?? "") ? (outreachStage as OutreachStage) : "listed";
  // after an agreement ends, a newer outreach step (talking again) wins
  if ((agreement === "ended" || agreement === "expired") && manual === "listed") return "ended";
  return manual;
}

const ORIGINS: Record<string, string> = {
  ai_research: "AI research",
  ai: "AI research",
  brochure_extract: "Brochure",
  brochure: "Brochure",
  admin_ingestion: "Staff",
  admin: "Staff",
  manual: "Staff",
  self_reg: "Hospital itself",
  portal: "Hospital itself",
  contribution: "Community",
  crowd: "Community",
};
export const originLabel = (source: string | null) => ORIGINS[source ?? ""] ?? "Other";

export type Terms = {
  domestic: boolean;
  international: boolean;
  domesticPercent: number | null;
  internationalPercent: number | null;
  services: string | null;
  deskContact: string | null;
  answerHours: string | null;
  validFrom: string | null;
  validUntil: string | null;
  documentUrl: string | null;
};

/** What is still missing before a hospital can be signed. Empty means it can. */
export function missingForSigning(terms: Terms | null | undefined, today = new Date().toISOString().slice(0, 10)): string[] {
  if (!terms) return ["the agreed terms", "the signed document"];
  const missing: string[] = [];
  if (!terms.domestic && !terms.international) missing.push("at least one scope (India or international)");
  if (terms.domestic && terms.domesticPercent === null) missing.push("the percentage for patients in India");
  if (terms.international && terms.internationalPercent === null) missing.push("the percentage for international patients");
  if (!terms.services?.trim()) missing.push("services and specialities covered");
  if (!terms.deskContact?.trim()) missing.push("the booking desk contact");
  if (!terms.answerHours?.trim()) missing.push("answer hours");
  if (!terms.validFrom) missing.push("the start date");
  if (terms.validUntil && terms.validUntil < today) missing.push("an end date that has not passed");
  if (!terms.documentUrl) missing.push("the signed document");
  return missing;
}

export const isOverdue = (followUp: Date | null | undefined, now = new Date()) => !!followUp && followUp.getTime() < now.getTime();

/**
 * How much a hospital is worth chasing: patients who asked for it count most, then its size and rating.
 * An overdue follow-up puts it ahead of any hospital that is not overdue.
 */
export function priorityScore(input: { requests: number; citySearches: number; doctors: number; rating: number; reviewCount: number; overdue: boolean }): number {
  const score =
    input.requests * 20 +
    Math.min(input.citySearches, 500) / 10 +
    Math.min(input.doctors, 100) +
    (input.reviewCount >= 5 ? input.rating * 4 : 0);
  return Math.round(score) + (input.overdue ? 100_000 : 0);
}

export type FunnelRow = { key: string; total: number } & Record<Stage, number>;

/** Hospitals per stage, grouped by whatever `keyOf` returns (a city, an origin); biggest groups first. */
export function funnel<T extends { stage: Stage }>(rows: T[], keyOf: (row: T) => string): FunnelRow[] {
  const groups = new Map<string, FunnelRow>();
  for (const row of rows) {
    const key = keyOf(row) || "Unknown";
    let group = groups.get(key);
    if (!group) {
      group = { key, total: 0, ...(Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>) };
      groups.set(key, group);
    }
    group.total++;
    group[row.stage]++;
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}
