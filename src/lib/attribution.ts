/**
 * Where a visitor came from, remembered for 30 days in this browser (first-party, no personal data).
 * It lets an enquiry made days later, or on another page, still say which ad or search brought the visitor.
 *
 * Rule: a campaign link (utm_*, or Facebook/Google click ids) always replaces what was stored; a visit
 * without one keeps what was stored, so a later direct visit never erases the campaign.
 */

export type Attribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  /** Google Ads and Facebook ad click ids: they let an enquiry be traced to the exact ad click */
  gclid?: string;
  fbclid?: string;
  landingPath?: string;
  referrerHost?: string;
};

export type StoredAttribution = Attribution & { savedAt: number };

export const ATTRIBUTION_KEY = "eh_attr";
export const ATTRIBUTION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const clean = (value: string | null | undefined, max = 80) => value?.trim().slice(0, max) || undefined;

/** Reads the address and referrer of the current visit. */
export function parseAttribution(search: string, referrer: string, host: string, pathname: string): Attribution {
  const query = new URLSearchParams(search);
  let utmSource = clean(query.get("utm_source"));
  let utmMedium = clean(query.get("utm_medium"));
  // ad clicks without tagged links are still recognisable
  if (!utmSource && query.get("fbclid")) {
    utmSource = "facebook";
    utmMedium = utmMedium ?? "cpc";
  }
  if (!utmSource && query.get("gclid")) {
    utmSource = "google";
    utmMedium = utmMedium ?? "cpc";
  }
  let referrerHost: string | undefined;
  try {
    const refHost = referrer ? new URL(referrer).host : "";
    referrerHost = refHost && refHost !== host ? refHost : undefined;
  } catch {
    referrerHost = undefined;
  }
  return {
    utmSource,
    utmMedium,
    utmCampaign: clean(query.get("utm_campaign"), 120),
    utmContent: clean(query.get("utm_content"), 120),
    gclid: clean(query.get("gclid"), 200),
    fbclid: clean(query.get("fbclid"), 200),
    landingPath: pathname,
    referrerHost,
  };
}

export const hasCampaign = (value: Attribution) => Boolean(value.utmSource || value.gclid || value.fbclid);

/** Decides what to keep: see the rule above. */
export function mergeAttribution(stored: StoredAttribution | null, fresh: Attribution, now: number): StoredAttribution {
  const usable = stored && now - stored.savedAt < ATTRIBUTION_MAX_AGE_MS ? stored : null;
  if (hasCampaign(fresh)) return { ...fresh, savedAt: now };
  if (usable) return usable;
  return { ...fresh, savedAt: now };
}

function readStored(): StoredAttribution | null {
  try {
    const raw = window.localStorage.getItem(ATTRIBUTION_KEY);
    const value = raw ? (JSON.parse(raw) as StoredAttribution) : null;
    return value && typeof value.savedAt === "number" ? value : null;
  } catch {
    return null;
  }
}

/** Call on every page load: stores the merged attribution and returns it. Never throws. */
export function captureAttribution(): Attribution {
  const fresh = parseAttribution(window.location.search, document.referrer, window.location.host, window.location.pathname);
  const merged = mergeAttribution(readStored(), fresh, Date.now());
  try {
    window.localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(merged));
  } catch {
    // private mode or full storage: attribution simply lasts for this page
  }
  const { savedAt: _savedAt, ...attribution } = merged;
  void _savedAt;
  return attribution;
}

/** What was remembered for this visitor, for an enquiry form to send along. Empty when nothing is stored. Never throws. */
export function readAttribution(): Attribution {
  const stored = readStored();
  if (!stored || Date.now() - stored.savedAt >= ATTRIBUTION_MAX_AGE_MS) return {};
  const { savedAt: _savedAt, ...attribution } = stored;
  void _savedAt;
  return attribution;
}

/** The ad click ids and landing page of a visit, for an enquiry's context; undefined when there are none. */
export function clickContext(attribution: Attribution): { gclid?: string; fbclid?: string; landingPath?: string } | undefined {
  const { gclid, fbclid, landingPath } = attribution;
  return gclid || fbclid ? { gclid, fbclid, landingPath } : undefined;
}
