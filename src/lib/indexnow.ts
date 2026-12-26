/**
 * Tells Bing and other IndexNow search engines which pages changed, so doctor and hospital updates are found
 * within hours instead of days. Needs INDEXNOW_KEY (any 8-128 letters, digits or dashes); without it nothing is sent.
 * The key file is served at /api/indexnow/key and named to the engines through keyLocation.
 */
import { SITE_URL } from "@/lib/site-url";

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/IndexNow";
const MAX_URLS = 10_000;

export const indexNowKey = (): string | null => {
  const key = (process.env.INDEXNOW_KEY ?? "").trim();
  return /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : null;
};

/** Public addresses of records changed since `since`, plus any extra pages. */
export function changedUrls(
  records: { hospitals: { slug: string; changed: Date | null }[]; doctors: { slug: string; changed: Date | null }[] },
  since: Date,
  extra: string[] = [],
): string[] {
  const fresh = (changed: Date | null) => Boolean(changed && changed.getTime() >= since.getTime());
  return [
    ...extra,
    ...records.hospitals.filter((r) => fresh(r.changed)).map((r) => `${SITE_URL}/hospitals/${r.slug}`),
    ...records.doctors.filter((r) => fresh(r.changed)).map((r) => `${SITE_URL}/doctors/${r.slug}`),
  ].slice(0, MAX_URLS);
}

/** Sends the list; returns the engine's status code, or null when there is nothing to send or no key. */
export async function submitToIndexNow(urls: string[], send: typeof fetch = fetch): Promise<number | null> {
  const key = indexNowKey();
  if (!key || urls.length === 0) return null;
  const response = await send(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(SITE_URL).host, key, keyLocation: `${SITE_URL}/api/indexnow/key`, urlList: urls }),
  });
  return response.status;
}
