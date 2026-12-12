import { redirect } from "next/navigation";

import { legacySearchPhrase } from "@/lib/legacy-links";

type Params = { params: Promise<{ slug: string; id: string }> };

/** Old-site treatment links ("/treatment/Knee-Replacement/5231") open the treatment search for that name. */
export default async function LegacyTreatmentPage({ params }: Params) {
  const { slug } = await params;
  const phrase = legacySearchPhrase(slug);
  redirect(phrase ? `/treatments?q=${encodeURIComponent(phrase)}` : "/treatments");
}
