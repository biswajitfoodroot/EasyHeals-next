import { redirect } from "next/navigation";

import { OnboardingAdmin } from "@/components/admin/onboarding/OnboardingAdmin";
import { getAuthFromCookies } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** The hospital onboarding pipeline. The API enforces the same roles, and limits advisors to their own hospitals. */
export default async function OnboardingPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!["owner", "admin", "admin_manager", "advisor"].includes(auth.role)) redirect("/admin");
  return <OnboardingAdmin role={auth.role} />;
}
