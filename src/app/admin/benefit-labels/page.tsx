import { redirect } from "next/navigation";

import { BenefitLabelsAdmin } from "@/components/admin/BenefitLabelsAdmin";
import { getAuthFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function BenefitLabelsPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!["owner", "admin"].includes(auth.role)) redirect("/admin");
  return <BenefitLabelsAdmin />;
}
