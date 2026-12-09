import { redirect } from "next/navigation";

import { DemandReportAdmin } from "@/components/admin/DemandReportAdmin";
import { getAuthFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Owner and admin see what patients search for against the pages and network providers EasyHeals has. */
export default async function DemandReportPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!["owner", "admin"].includes(auth.role)) redirect("/admin");
  return <DemandReportAdmin />;
}
