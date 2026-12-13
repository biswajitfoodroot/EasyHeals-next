import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkGoogleConnection, getAccessToken, readGoogleConfig, resetGoogleTokenCache, runGa4Report, type GoogleConfig } from "@/lib/insights/google";

const env = {
  GOOGLE_OAUTH_CLIENT_ID: "client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "client-secret-VALUE",
  GOOGLE_OAUTH_REFRESH_TOKEN: "refresh-token-VALUE-1234",
  GA4_PROPERTY_ID: "292977820",
  GSC_SITE_URL: "sc-domain:easyheals.com",
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fake Google: answers by address. */
function fakeGoogle(overrides: Partial<Record<"token" | "ga4" | "sites" | "query" | "tokeninfo", Response>> = {}) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("tokeninfo")) return overrides.tokeninfo ?? reply({ scope: "https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly" });
    if (url.includes("oauth2.googleapis.com/token")) return overrides.token ?? reply({ access_token: "access-VALUE", expires_in: 3600 });
    if (url.includes(":runReport")) {
      return overrides.ga4 ?? reply({ rowCount: 2, rows: [{ dimensionValues: [{ value: "google / organic" }], metricValues: [{ value: "179" }, { value: "169" }] }, { dimensionValues: [{ value: "(direct) / (none)" }], metricValues: [{ value: "123" }, { value: "115" }] }] });
    }
    if (url.endsWith("/sites")) return overrides.sites ?? reply({ siteEntry: [{ siteUrl: "sc-domain:easyheals.com", permissionLevel: "siteOwner" }] });
    if (url.includes("searchAnalytics/query")) return overrides.query ?? reply({ rows: [{ keys: [], clicks: 40, impressions: 900, ctr: 0.04, position: 12 }] });
    return reply({}, 404);
  }) as unknown as typeof fetch;
}

beforeEach(() => resetGoogleTokenCache());

describe("Google settings", () => {
  it("names missing settings without values", () => {
    const { config, missing } = readGoogleConfig({ GA4_PROPERTY_ID: "1" });
    expect(config).toBeNull();
    expect(missing).toEqual(["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN", "GSC_SITE_URL"]);
  });

  it("reads a complete set", () => {
    expect(readGoogleConfig(env).config?.ga4PropertyId).toBe("292977820");
  });
});

describe("connection check", () => {
  it("reports not configured without calling Google", async () => {
    const fetchImpl = fakeGoogle();
    const health = await checkGoogleConnection({}, fetchImpl);
    expect(health.configured).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("passes when both products answer, returning counts only", async () => {
    const health = await checkGoogleConnection(env, fakeGoogle(), new Date("2026-12-12T00:00:00Z"));
    expect(health.token?.ok).toBe(true);
    expect(health.ga4).toMatchObject({ ok: true, sourceMediumRows: 2, sessionsLast7Days: 302 });
    expect(health.searchConsole).toMatchObject({ ok: true, permissionLevel: "siteOwner", clicksLast28Days: 40, impressionsLast28Days: 900 });
    expect(JSON.stringify(health)).not.toMatch(/VALUE/);
  });

  it("stops at a bad token and never leaks the secret", async () => {
    const health = await checkGoogleConnection(env, fakeGoogle({ token: reply({ error: "invalid_grant", error_description: "Token has been expired refresh-token-VALUE-1234" }, 400) }));
    expect(health.token).toEqual({ ok: false, error: "token 400 invalid_grant" });
    expect(health.ga4).toBeNull();
    expect(JSON.stringify(health)).not.toMatch(/VALUE/);
  });

  it("shows a GA4 permission failure but still checks Search Console", async () => {
    const health = await checkGoogleConnection(env, fakeGoogle({ ga4: reply({ error: { status: "PERMISSION_DENIED", message: "nope" } }, 403) }));
    expect(health.ga4).toEqual({ ok: false, error: "ga4 403 PERMISSION_DENIED" });
    expect(health.searchConsole?.ok).toBe(true);
  });

  it("flags a Search Console site the account cannot see", async () => {
    const health = await checkGoogleConnection(env, fakeGoogle({ sites: reply({}) }));
    expect(health.searchConsole).toMatchObject({ ok: false, sitesVisible: 0 });
  });
});

describe("diagnosis", () => {
  it("shows Google's reason code but never its free text", async () => {
    const health = await checkGoogleConnection(env, fakeGoogle({ ga4: reply({ error: { status: "PERMISSION_DENIED", message: "secret words here", details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } }, 403) }));
    expect(health.ga4).toEqual({ ok: false, error: "ga4 403 PERMISSION_DENIED ACCESS_TOKEN_SCOPE_INSUFFICIENT" });
    expect(JSON.stringify(health)).not.toMatch(/secret words/);
  });

  it("reports which permissions the token holds", async () => {
    const health = await checkGoogleConnection(env, fakeGoogle({ tokeninfo: reply({ scope: "https://www.googleapis.com/auth/webmasters.readonly" }) }));
    expect(health.token).toMatchObject({ ok: true, hasAnalyticsScope: false, hasSearchConsoleScope: true, scopes: ["webmasters.readonly"] });
  });
});

describe("access token", () => {
  const config = readGoogleConfig(env).config as GoogleConfig;

  it("is reused until it nears expiry", async () => {
    const fetchImpl = fakeGoogle();
    await getAccessToken(config, fetchImpl);
    await getAccessToken(config, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("turns a GA4 reply into plain numbers", async () => {
    const report = await runGa4Report(config, { startDate: "7daysAgo", endDate: "yesterday", dimensions: ["sessionSourceMedium"], metrics: ["sessions", "activeUsers"] }, fakeGoogle());
    expect(report.rows[0]).toEqual({ dimensions: ["google / organic"], metrics: [179, 169] });
  });
});
