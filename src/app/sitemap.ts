import type { MetadataRoute } from "next";

import { listAllSlugs } from "@/lib/profile-data";
import { SITE_URL } from "@/lib/site-url";

export const revalidate = 3600;

type Entry = { slug: string; changed: Date | null };

/** The latest of these dates, or none: search engines distrust a sitemap where everything changed "now". */
function latest(entries: Entry[]): Date | undefined {
  let best: number | undefined;
  for (const entry of entries) {
    const time = entry.changed?.getTime();
    if (time && !Number.isNaN(time) && (best === undefined || time > best)) best = time;
  }
  return best === undefined ? undefined : new Date(best);
}

const when = (date: Date | null) => (date && !Number.isNaN(date.getTime()) ? { lastModified: date } : {});

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE_URL;

  const { hospitals, doctors, treatments } = await listAllSlugs();
  const hospitalsChanged = latest(hospitals);
  const doctorsChanged = latest(doctors);
  const treatmentsChanged = latest(treatments);
  const anyChanged = latest([...hospitals, ...doctors, ...treatments]);

  // directory pages change when one of their entries does
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, ...when(anyChanged ?? null), changeFrequency: "daily", priority: 1 },
    { url: `${base}/hospitals`, ...when(hospitalsChanged ?? null), changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/doctors`, ...when(doctorsChanged ?? null), changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/treatments`, ...when(treatmentsChanged ?? null), changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/diagnostics`, changeFrequency: "weekly", priority: 0.8 },
  ];

  const hospitalRoutes: MetadataRoute.Sitemap = hospitals.map(({ slug, changed }) => ({
    url: `${base}/hospitals/${slug}`,
    ...when(changed),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const doctorRoutes: MetadataRoute.Sitemap = doctors.map(({ slug, changed }) => ({
    url: `${base}/doctors/${slug}`,
    ...when(changed),
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const treatmentRoutes: MetadataRoute.Sitemap = treatments.map(({ slug, changed }) => ({
    url: `${base}/treatments/${slug}`,
    ...when(changed),
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [...staticRoutes, ...hospitalRoutes, ...doctorRoutes, ...treatmentRoutes];
}
