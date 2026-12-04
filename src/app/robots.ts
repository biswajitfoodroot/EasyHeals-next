import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // staff and patient areas are never useful in search results; /api stays
      // open because some public pages load their data from it in the browser
      disallow: ["/admin", "/dashboard", "/provider-management", "/portal"],
    },
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/mt-sitemap.xml`],
  };
}
