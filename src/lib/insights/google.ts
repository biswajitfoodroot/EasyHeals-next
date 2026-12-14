/**
 * Read-only connection to Google Analytics 4 and Search Console for the owner/admin insights report.
 *
 * Uses one OAuth refresh token (an internal app, consented once by the EasyHeals admin account) with
 * the read-only scopes analytics.readonly and webmasters.readonly. Nothing is ever written to Google.
 *
 * Secrets stay in environment variables and never appear in a result or an error message.
 * Only aggregate figures leave Google: no user-level or personal data is requested.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const GA4_URL = "https://analyticsdata.googleapis.com/v1beta";
const GSC_URL = "https://www.googleapis.com/webmasters/v3";
const TIMEOUT_MS = 15_000;

type FetchFn = typeof fetch;

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  ga4PropertyId: string;
  gscSiteUrl: string;
};

/** Reads the settings; any that is missing is reported by name (never its value). */
export function readGoogleConfig(source: Record<string, string | undefined> = process.env): { config: GoogleConfig | null; missing: string[] } {
  const wanted = {
    clientId: "GOOGLE_OAUTH_CLIENT_ID",
    clientSecret: "GOOGLE_OAUTH_CLIENT_SECRET",
    refreshToken: "GOOGLE_OAUTH_REFRESH_TOKEN",
    ga4PropertyId: "GA4_PROPERTY_ID",
    gscSiteUrl: "GSC_SITE_URL",
  } as const;
  const values: Partial<GoogleConfig> = {};
  const missing: string[] = [];
  for (const [key, name] of Object.entries(wanted)) {
    const value = source[name]?.trim();
    if (value) values[key as keyof GoogleConfig] = value;
    else missing.push(name);
  }
  return missing.length ? { config: null, missing } : { config: values as GoogleConfig, missing };
}

/** A failure that is safe to show: a short code and the HTTP status, never a secret or response body. */
export class GoogleApiError extends Error {
  constructor(public readonly where: string, public readonly status: number, public readonly code: string) {
    super(`${where}: HTTP ${status} ${code}`);
  }
}

async function call(fetchImpl: FetchFn, where: string, url: string, init: RequestInit): Promise<unknown> {
  const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!response.ok) {
    const body = json as { error?: string | { status?: string; details?: { reason?: string }[]; errors?: { reason?: string }[] } } | null;
    const base = typeof body?.error === "string" ? body.error : (body?.error?.status ?? "ERROR");
    const detail = typeof body?.error === "object" ? (body.error.details?.find((item) => item.reason)?.reason ?? body.error.errors?.[0]?.reason) : undefined;
    // a short machine code only: never Google's free-text message
    const safe = (value: string) => value.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60);
    throw new GoogleApiError(where, response.status, detail ? `${safe(base)} ${safe(detail)}` : safe(base));
  }
  return json;
}

let cached: { token: string; expiresAt: number; key: string } | null = null;

/** Exchanges the refresh token for a short-lived access token, reused until a minute before it expires. */
export async function getAccessToken(config: GoogleConfig, fetchImpl: FetchFn = fetch): Promise<string> {
  const key = `${config.clientId}:${config.refreshToken.slice(-8)}`;
  if (cached && cached.key === key && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const json = (await call(fetchImpl, "token", TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
    }),
  })) as { access_token?: string; expires_in?: number } | null;
  if (!json?.access_token) throw new GoogleApiError("token", 200, "NO_ACCESS_TOKEN");
  cached = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3000) * 1000, key };
  return json.access_token;
}

/** The permission names the token holds (not the token itself). Empty if Google cannot say. */
export async function getGrantedScopes(config: GoogleConfig, fetchImpl: FetchFn = fetch): Promise<string[]> {
  const token = await getAccessToken(config, fetchImpl);
  const json = (await call(fetchImpl, "tokeninfo", `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`, {})) as { scope?: string } | null;
  return (json?.scope ?? "").split(" ").filter(Boolean).map((scope) => scope.replace("https://www.googleapis.com/auth/", ""));
}

export function resetGoogleTokenCache() {
  cached = null;
}

export type Ga4Report = { dimensions: string[]; metrics: string[]; rows: { dimensions: string[]; metrics: number[] }[]; rowCount: number };

/** One GA4 Data API report. Dates are GA4 style: "7daysAgo", "yesterday" or YYYY-MM-DD. */
export async function runGa4Report(
  config: GoogleConfig,
  request: { startDate: string; endDate: string; dimensions: string[]; metrics: string[]; limit?: number; offset?: number; landingPageContains?: string },
  fetchImpl: FetchFn = fetch,
): Promise<Ga4Report> {
  const token = await getAccessToken(config, fetchImpl);
  const json = (await call(fetchImpl, "ga4", `${GA4_URL}/properties/${encodeURIComponent(config.ga4PropertyId)}:runReport`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      dateRanges: [{ startDate: request.startDate, endDate: request.endDate }],
      dimensions: request.dimensions.map((name) => ({ name })),
      metrics: request.metrics.map((name) => ({ name })),
      limit: request.limit ?? 100,
      offset: request.offset ?? 0,
      ...(request.landingPageContains ? { dimensionFilter: { filter: { fieldName: "landingPage", stringFilter: { matchType: "CONTAINS", value: request.landingPageContains } } } } : {}),
    }),
  })) as { rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[]; rowCount?: number } | null;
  return {
    dimensions: request.dimensions,
    metrics: request.metrics,
    rowCount: json?.rowCount ?? 0,
    rows: (json?.rows ?? []).map((row) => ({
      dimensions: (row.dimensionValues ?? []).map((item) => item.value ?? ""),
      metrics: (row.metricValues ?? []).map((item) => Number(item.value ?? 0)),
    })),
  };
}

export type GscSite = { siteUrl: string; permissionLevel: string };

export async function listGscSites(config: GoogleConfig, fetchImpl: FetchFn = fetch): Promise<GscSite[]> {
  const token = await getAccessToken(config, fetchImpl);
  const json = (await call(fetchImpl, "gsc-sites", `${GSC_URL}/sites`, { headers: { authorization: `Bearer ${token}` } })) as {
    siteEntry?: { siteUrl?: string; permissionLevel?: string }[];
  } | null;
  return (json?.siteEntry ?? []).map((site) => ({ siteUrl: site.siteUrl ?? "", permissionLevel: site.permissionLevel ?? "" }));
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

/** Search Console search analytics. Dates are YYYY-MM-DD; data lags about 2-3 days. */
export async function queryGsc(
  config: GoogleConfig,
  request: { startDate: string; endDate: string; dimensions?: string[]; rowLimit?: number; startRow?: number },
  fetchImpl: FetchFn = fetch,
): Promise<GscRow[]> {
  const token = await getAccessToken(config, fetchImpl);
  const json = (await call(fetchImpl, "gsc-query", `${GSC_URL}/sites/${encodeURIComponent(config.gscSiteUrl)}/searchAnalytics/query`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ startDate: request.startDate, endDate: request.endDate, dimensions: request.dimensions ?? [], rowLimit: request.rowLimit ?? 1000, startRow: request.startRow ?? 0 }),
  })) as { rows?: GscRow[] } | null;
  return json?.rows ?? [];
}

export type SourceCheck = { ok: boolean; error?: string; [detail: string]: unknown };
export type GoogleHealth = {
  configured: boolean;
  missing: string[];
  token: SourceCheck | null;
  ga4: SourceCheck | null;
  searchConsole: SourceCheck | null;
};

const day = (offset: number, now: Date) => new Date(now.getTime() - offset * 86_400_000).toISOString().slice(0, 10);
const reason = (err: unknown) => (err instanceof GoogleApiError ? `${err.where} ${err.status} ${err.code}` : "unexpected error");

/** Counts only: proves each connection works without returning any report content. */
export async function checkGoogleConnection(
  source: Record<string, string | undefined> = process.env,
  fetchImpl: FetchFn = fetch,
  now: Date = new Date(),
): Promise<GoogleHealth> {
  const { config, missing } = readGoogleConfig(source);
  if (!config) return { configured: false, missing, token: null, ga4: null, searchConsole: null };

  resetGoogleTokenCache();
  const result: GoogleHealth = { configured: true, missing: [], token: null, ga4: null, searchConsole: null };

  try {
    await getAccessToken(config, fetchImpl);
    const scopes: string[] = await getGrantedScopes(config, fetchImpl).catch(() => [] as string[]);
    result.token = {
      ok: true,
      scopes,
      hasAnalyticsScope: scopes.includes("analytics.readonly"),
      hasSearchConsoleScope: scopes.includes("webmasters.readonly"),
    };
  } catch (err) {
    result.token = { ok: false, error: reason(err) };
    return result; // nothing else can work without a token
  }

  try {
    const report = await runGa4Report(config, { startDate: "7daysAgo", endDate: "yesterday", dimensions: ["sessionSourceMedium"], metrics: ["sessions", "activeUsers"], limit: 100 }, fetchImpl);
    result.ga4 = {
      ok: true,
      propertyId: config.ga4PropertyId,
      sourceMediumRows: report.rowCount,
      sessionsLast7Days: report.rows.reduce((sum, row) => sum + (row.metrics[0] ?? 0), 0),
    };
  } catch (err) {
    result.ga4 = { ok: false, error: reason(err) };
  }

  try {
    const sites = await listGscSites(config, fetchImpl);
    const match = sites.find((site) => site.siteUrl === config.gscSiteUrl);
    if (!match) {
      result.searchConsole = { ok: false, error: "configured site not in the account's list", sitesVisible: sites.length };
    } else {
      const rows = await queryGsc(config, { startDate: day(31, now), endDate: day(3, now), dimensions: [], rowLimit: 1 }, fetchImpl);
      result.searchConsole = {
        ok: true,
        permissionLevel: match.permissionLevel,
        sitesVisible: sites.length,
        clicksLast28Days: rows.reduce((sum, row) => sum + row.clicks, 0),
        impressionsLast28Days: rows.reduce((sum, row) => sum + row.impressions, 0),
      };
    }
  } catch (err) {
    result.searchConsole = { ok: false, error: reason(err) };
  }

  return result;
}
