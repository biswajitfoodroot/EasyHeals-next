import { redirect } from "next/navigation";

import { InsightsAdmin } from "@/components/admin/InsightsAdmin";
import { getAuthFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Owner and admin see where visitors come from, what they do, and what marketing brings in. */
export default async function InsightsPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!["owner", "admin"].includes(auth.role)) redirect("/admin");
  return <InsightsAdmin />;
}
