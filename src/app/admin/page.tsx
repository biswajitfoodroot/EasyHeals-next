import { asc, desc, getTableColumns } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import AdminDashboardClient from "@/app/admin/AdminDashboardClient";
import { db } from "@/db/client";
import { hospitals, taxonomyNodes } from "@/db/schema";
import { getAuthFromCookies } from "@/lib/auth";
import { hospitalNetworkAgreementId, hospitalNetworkTierCode, isNetworkHospital, NETWORK_DIRECTORY_LIMIT } from "@/lib/profile-data";

const ADMIN_ROLES = ["owner", "admin", "admin_manager", "admin_editor", "advisor"];

export default async function AdminDashboardPage() {
  const auth = await getAuthFromCookies();
  if (!auth) redirect("/admin/login");
  if (!ADMIN_ROLES.includes(auth.role)) redirect("/");

  const hospitalColumns = { ...getTableColumns(hospitals), networkTierCode: hospitalNetworkTierCode, networkAgreementId: hospitalNetworkAgreementId };

  const [hospitalRows, networkHospitalRows, nodeRows] = await Promise.all([
    db.select(hospitalColumns).from(hospitals).orderBy(desc(hospitals.createdAt)).limit(500),
    // Fetched separately so network hospitals older than the recent 500 are listed on first load
    db.select(hospitalColumns).from(hospitals).where(isNetworkHospital).orderBy(asc(hospitals.name)).limit(NETWORK_DIRECTORY_LIMIT),
    db.select().from(taxonomyNodes).orderBy(desc(taxonomyNodes.createdAt)).limit(100),
  ]);

  return (
    <Suspense>
      <AdminDashboardClient
        me={{ fullName: auth.fullName, email: auth.email, role: auth.role }}
        hospitals={hospitalRows}
        networkHospitals={networkHospitalRows}
        nodes={nodeRows}
      />
    </Suspense>
  );
}
