/** Cleaning of what the 404 log stores. Pure functions, so they are easy to test. */

export function cleanMissingPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // query strings and fragments are dropped: they can hold tokens, names or search words
  const path = value.split(/[?#]/)[0].trim();
  if (!path.startsWith("/") || path.length > 200 || /[\u0000-\u001f\u007f]/.test(path)) return null;
  return path;
}

export function cleanReferrerHost(value: unknown, ownHost: string): string {
  if (typeof value !== "string" || !value) return "";
  try {
    const host = new URL(value).host.toLowerCase().slice(0, 100);
    return host && host !== ownHost.toLowerCase() ? host : "";
  } catch {
    return "";
  }
}

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|facebot|preview|monitor|headless|lighthouse|curl|wget|python|java\/|go-http|scanner|axios|node-fetch/i;

/** "bot" for crawlers and scripts, "browser" for a normal browser, "other" when there is nothing to tell. */
export function classifyUserAgent(userAgent: string | null | undefined): "bot" | "browser" | "other" {
  if (!userAgent) return "other";
  if (BOT.test(userAgent)) return "bot";
  return /mozilla\//i.test(userAgent) ? "browser" : "other";
}
