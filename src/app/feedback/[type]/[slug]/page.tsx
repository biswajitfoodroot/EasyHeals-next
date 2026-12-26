import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { doctors, hospitals } from "@/db/schema";

import { FeedbackForm } from "./FeedbackForm";

// a page to be shared with one patient at a time: never listed by search engines
export const metadata: Metadata = { title: "Share your experience", robots: { index: false, follow: false } };

type Params = { type: string; slug: string };

export default async function FeedbackPage({ params }: { params: Promise<Params> }) {
  const { type, slug } = await params;
  if (type !== "doctor" && type !== "hospital") notFound();
  const [row] = type === "doctor"
    ? await db.select({ id: doctors.id, name: doctors.fullName }).from(doctors).where(and(eq(doctors.slug, slug), eq(doctors.isActive, true))).limit(1)
    : await db.select({ id: hospitals.id, name: hospitals.name }).from(hospitals).where(eq(hospitals.slug, slug)).limit(1);
  if (!row) notFound();
  return <FeedbackForm entityType={type} entityId={row.id} name={row.name} />;
}
