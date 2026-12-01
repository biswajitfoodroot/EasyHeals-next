import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { AppError } from "@/lib/errors/app-error";
import { mtCrmSettings } from "@/lib/medical-tourism/config";
import { crmSummary } from "@/lib/medical-tourism/server/crm-delivery";
import { enquirySummary, listEnquiries, listSchema } from "@/lib/medical-tourism/server/enquiries";
import { MT_STAFF_ROLES, staffRequest } from "@/lib/medical-tourism/server/http";

/** Enquiry list without contact details, plus counts. */
export const GET = (req: NextRequest) =>
  staffRequest(req, MT_STAFF_ROLES, async () => {
    const filters = listSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!filters.success) throw new AppError("VALIDATION_ERROR", "Invalid filter", "Invalid filter", 400);
    const [list, summary, crm] = await Promise.all([listEnquiries(db, filters.data), enquirySummary(db), crmSummary(db)]);
    return { ...list, summary, crm: { ...crm, url: mtCrmSettings()?.url ?? null } };
  });
