/**
 * The public address that patients and search engines see (action register H1).
 * Canonical links, sitemaps, robots.txt and links shared with patients use it.
 * Server-to-server calls keep using APP_BASE_URL.
 */
export const SITE_URL = (process.env.PUBLIC_SITE_URL || "https://easyheals.com").replace(/\/+$/, "");

/** Older addresses that serve the same site; their pages move to SITE_URL. */
export const LEGACY_HOSTS: ReadonlySet<string> = new Set([
  "medipedia.co.in",
  "www.medipedia.co.in",
  "easy-heals-next.vercel.app",
  "easyheals-next.vercel.app",
]);
