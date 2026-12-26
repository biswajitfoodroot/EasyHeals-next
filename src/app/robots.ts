import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-url";

// staff and patient areas are never useful in search results; /api stays
// open because some public pages load their data from it in the browser
const PRIVATE = ["/admin", "/dashboard", "/provider-management", "/portal"];

// AI search and answer tools may read the public site on purpose (plan item 19)
// Meta, Amazon, Apple, Common Crawl and DuckDuckGo's assistant were added on 26 Dec 2026 so patients abroad can find the site
// through more assistants. Only crawlers that identify themselves and respect this file are listed; the rest are
// handled by the host's bot protection and the rate limits on public forms (the file is a request, not a lock).
const AI_CRAWLERS = [
  "GPTBot", "ChatGPT-User", "OAI-SearchBot", "PerplexityBot", "Perplexity-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "Google-Extended",
  "Applebot", "Applebot-Extended", "Amazonbot", "CCBot", "meta-externalagent", "meta-externalfetcher", "FacebookBot", "DuckAssistBot", "MistralAI-User",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/mt-sitemap.xml`],
  };
}
