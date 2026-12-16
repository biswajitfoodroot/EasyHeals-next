import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { doctors } from "@/db/schema";

import { legacyDoctorName } from "./legacy-links";

/**
 * The profile slug for an old-site doctor address, when the name matches exactly ONE active
 * doctor. Two doctors with the same name, or none, return null (the caller shows search instead),
 * so nobody is ever sent to the wrong doctor.
 */
export async function slugForLegacyDoctor(phrase: string): Promise<string | null> {
  const name = legacyDoctorName(phrase);
  if (name.length < 5) return null;
  try {
    const rows = await db
      .select({ slug: doctors.slug })
      .from(doctors)
      .where(and(
        eq(doctors.isActive, true),
        sql`lower(trim(replace(replace(replace(${doctors.fullName}, 'Dr. ', ''), 'Dr ', ''), 'DR. ', ''))) = ${name}`,
      ))
      .limit(2);
    return rows.length === 1 ? rows[0].slug : null;
  } catch {
    return null;
  }
}
