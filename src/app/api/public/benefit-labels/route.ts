import { NextResponse } from "next/server";

import { loadBenefitLabels } from "@/lib/benefit-labels";

export const revalidate = 300;

/** The chip wording overrides, public because the chips are on public pages. */
export async function GET() {
  return NextResponse.json({ labels: await loadBenefitLabels() }, { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } });
}
