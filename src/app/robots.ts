import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-url";

// staff and patient areas are never useful in search results; /api stays
// open because some public pages load their data from it in the browser
const PRIVATE = ["/admin", "/dashboard", "/provider-management", "/portal"];

// AI search and answer tools may read the public site on purpose (plan item 19)
const AI_CRAWLERS = ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "PerplexityBot", "ClaudeBot", "Claude-User", "Claude-SearchBot", "Google-Extended"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/mt-sitemap.xml`],
  };
}
