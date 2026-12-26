/**
 * Domestic or international visitor (action register B4, B5).
 *
 * A visitor outside India gets a gentle pointer to Medical Tourism. It is never an automatic
 * redirect. Whatever the visitor chooses is remembered in a cookie, so the pointer never nags.
 */

export const AUDIENCE_COOKIE = "eh_audience";
export type Audience = "domestic" | "international";

/** Pages where the pointer must not appear: the medical tourism site itself, sign-in and staff areas. */
const QUIET_PREFIXES = ["/medicaltourism", "/admin", "/dashboard", "/portal", "/provider-management", "/login", "/unauthorized", "/api"];

/** Doctor and hospital pages carry their own panel for visitors from abroad, so the corner card stays away. */
const PROFILE_PAGE = /^\/(doctors|hospitals)\/[^/]+/;

export function readAudience(cookieHeader: string | null | undefined): Audience | null {
  const match = (cookieHeader ?? "").match(new RegExp(`(?:^|;\\s*)${AUDIENCE_COOKIE}=([^;]+)`));
  const value = match?.[1]?.trim();
  return value === "domestic" || value === "international" ? value : null;
}

/** Cookie text that remembers a choice for a year. */
export function audienceCookie(value: Audience): string {
  return `${AUDIENCE_COOKIE}=${value}; path=/; max-age=${365 * 24 * 3600}; SameSite=Lax`;
}

/**
 * Show the pointer only to a visitor whose country is known and is not India,
 * on a public page, who has not already made a choice.
 */
export function shouldShowInternationalHint(input: { country: string | null | undefined; pathname: string; audience: Audience | null }): boolean {
  const country = (input.country ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || country === "IN") return false;
  if (input.audience) return false;
  if (PROFILE_PAGE.test(input.pathname)) return false;
  return !QUIET_PREFIXES.some((prefix) => input.pathname === prefix || input.pathname.startsWith(`${prefix}/`));
}
