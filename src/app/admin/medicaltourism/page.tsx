import { redirect } from "next/navigation";

import { MtAdmin } from "@/components/medical-tourism/admin/MtAdmin";
import { getAuthFromCookies } from "@/lib/auth";
import { MT_MANAGER_ROLES, MT_STAFF_ROLES } from "@/lib/medical-tourism/server/http";

export const dynamic = "force-dynamic";

/** Coordinator screen for medical tourism. The APIs enforce the same roles. */
export default async function MedicalTourismAdminPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!MT_STAFF_ROLES.includes(auth.role)) redirect("/admin");
  return <MtAdmin canManage={MT_MANAGER_ROLES.includes(auth.role)} />;
}
