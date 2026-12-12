import { redirect } from "next/navigation";

import { legacySearchPhrase } from "@/lib/legacy-links";

type Params = { params: Promise<{ slug: string; id: string }> };

/** Old-site doctor links ("/doctor/Dr.-Name/12345") open the doctor search for that name. */
export default async function LegacyDoctorPage({ params }: Params) {
  const { slug } = await params;
  const phrase = legacySearchPhrase(slug);
  redirect(phrase ? `/doctors?q=${encodeURIComponent(phrase)}` : "/doctors");
}
