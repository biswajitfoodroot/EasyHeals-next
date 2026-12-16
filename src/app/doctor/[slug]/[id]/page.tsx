import { permanentRedirect, redirect } from "next/navigation";

import { legacySearchPhrase } from "@/lib/legacy-links";
import { slugForLegacyDoctor } from "@/lib/legacy-doctor";

type Params = { params: Promise<{ slug: string; id: string }> };

/**
 * Old-site doctor links ("/doctor/Dr.-Name/12345"): to that doctor's page when the name matches
 * exactly one doctor (permanent, so Google moves the old address's ranking across), otherwise to
 * the doctor search for that name.
 */
export default async function LegacyDoctorPage({ params }: Params) {
  const { slug } = await params;
  const phrase = legacySearchPhrase(slug);
  const match = phrase ? await slugForLegacyDoctor(phrase) : null;
  if (match) permanentRedirect(`/doctors/${match}`);
  redirect(phrase ? `/doctors?q=${encodeURIComponent(phrase)}` : "/doctors");
}
