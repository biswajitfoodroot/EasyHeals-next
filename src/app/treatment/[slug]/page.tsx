import { redirect } from "next/navigation";

import { legacySearchPhrase } from "@/lib/legacy-links";

type Params = { params: Promise<{ slug: string }> };

export default async function LegacyTreatmentAliasPage({ params }: Params) {
  const { slug } = await params;
  const phrase = legacySearchPhrase(slug);
  redirect(phrase ? `/treatments?q=${encodeURIComponent(phrase)}` : "/treatments");
}
