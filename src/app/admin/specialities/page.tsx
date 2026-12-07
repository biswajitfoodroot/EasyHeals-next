import { redirect } from "next/navigation";

import { SpecialityMapAdmin } from "@/components/admin/SpecialityMapAdmin";
import { getAuthFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Owner and admin approve which main speciality each treatment belongs to. The API enforces the same roles. */
export default async function SpecialitiesAdminPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!["owner", "admin"].includes(auth.role)) redirect("/admin");
  return <SpecialityMapAdmin />;
}
