import type { NextRequest } from "next/server";

import { db } from "@/db/client";
import { publicPost } from "@/lib/medical-tourism/server/http";
import { createPartnerRequest, partnerRequestSchema } from "@/lib/medical-tourism/server/partner-requests";

/** "Become a local partner" request. */
export const POST = (req: NextRequest) =>
  publicPost(req, partnerRequestSchema, async (input, ipHash) => {
    const { ref } = await createPartnerRequest(db, input, ipHash);
    return { ref };
  });
