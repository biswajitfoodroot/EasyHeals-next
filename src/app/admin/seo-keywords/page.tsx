import { redirect } from "next/navigation";

import { SeoKeywordAdmin } from "@/components/admin/SeoKeywordAdmin";
import { getAuthFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Owner and admin approve the phrases used on speciality-by-city pages. The API enforces the same roles. */
export default async function SeoKeywordsAdminPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!["owner", "admin"].includes(auth.role)) redirect("/admin");
  return <SeoKeywordAdmin />;
}
