import { NextRequest, NextResponse } from "next/server";

import { MT_BASE_PATH, isMtPath, mtLanguageFromPath } from "@/lib/medical-tourism/languages";
import { safeNextPath } from "@/lib/safe-next-path";
import { LEGACY_HOSTS, SITE_URL } from "@/lib/site-url";
// Note: do NOT import from Node's 'crypto' — middleware runs in Edge runtime.
// globalThis.crypto.randomUUID() is available in Edge/Web Crypto API.

/**
 * SECURITY MODEL (read before modifying):
 * This middleware is a REDIRECT GUARD only — it checks cookie presence
 * to redirect unauthenticated users to /admin/login before the page renders.
 * It does NOT validate session tokens (requires a DB round-trip).
 *
 * ACTUAL AUTH ENFORCEMENT happens inside each route handler via requireAuth()
 * (src/lib/auth.ts), which validates the token hash against the DB.
 *
 * Do NOT add business logic here assuming the session is valid.
 *
 * P1 ADDITIONS (Task 3.9):
 * - X-Request-Id header on every response (for distributed tracing)
 * - Rate limit headers on /api/v1/leads (enforce in route handler, signal here)
 * - Bot check: honeypot field signaled via header for downstream handlers
 */

const ADMIN_COOKIE = "easyheals_next_session";
const ADMIN_COOKIE_V2 = "eh_admin_session"; // new name (Task 1.2b migration)
const PATIENT_COOKIE = "eh_patient_session";

const SEARCH_PAGES = new Set(["/ask", "/hospitals", "/doctors", "/treatments", "/diagnostics"]);

const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://www.google-analytics.com https://connect.facebook.net https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "frame-src https://accounts.google.com https://api.razorpay.com https://td.doubleclick.net https://www.googletagmanager.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const requestId = globalThis.crypto.randomUUID();

  // ── One public address (H1): page visits on old domains move to easyheals.com.
  // Only GET and HEAD pages: API calls between services keep working.
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (LEGACY_HOSTS.has(host) && (req.method === "GET" || req.method === "HEAD") && !pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL(`${pathname}${req.nextUrl.search}`, SITE_URL), 308);
  }

  // ── Medical tourism: capitals in the address redirect to lowercase ─────────
  const lowerPath = pathname.toLowerCase();
  if (pathname !== lowerPath && isMtPath(lowerPath)) {
    const url = req.nextUrl.clone();
    url.pathname = lowerPath;
    return NextResponse.redirect(url, 308);
  }

  // ── Admin route guard ───────────────────────────────────────────────────────
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    const session =
      req.cookies.get(ADMIN_COOKIE_V2)?.value ??
      req.cookies.get(ADMIN_COOKIE)?.value;

    if (!session) {
      const redirectUrl = new URL("/admin/login", req.url);
      const response = NextResponse.redirect(redirectUrl);
      response.headers.set("X-Request-Id", requestId);
      return response;
    }
  }

  // ── Patient dashboard route guard ──────────────────────────────────────────
  if (pathname.startsWith("/dashboard")) {
    const session = req.cookies.get(PATIENT_COOKIE)?.value;
    if (!session) {
      const redirectUrl = new URL("/login", req.url);
      redirectUrl.searchParams.set("next", pathname);
      const response = NextResponse.redirect(redirectUrl);
      response.headers.set("X-Request-Id", requestId);
      return response;
    }
  }

  // ── Patient login redirect — already authenticated ──────────────────────
  // If a patient visits /login while holding a valid session cookie, skip the
  // login page entirely. Token validation happens in route handlers; this is
  // a cookie-presence shortcut (same contract as the dashboard guard above).
  if (pathname === "/login") {
    const session = req.cookies.get(PATIENT_COOKIE)?.value;
    if (session) {
      const destination = safeNextPath(req.nextUrl.searchParams.get("next"));
      const redirectUrl = new URL(destination, req.url);
      const response = NextResponse.redirect(redirectUrl);
      response.headers.set("X-Request-Id", requestId);
      return response;
    }
  }

  // ── Pass through all other routes ──────────────────────────────────────────
  // Medical tourism pages take their language from the address; tell the page
  // frame so it can set <html lang> and the text direction. Any value sent by
  // the browser itself is discarded.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.delete("x-mt-lang");
  if (pathname === MT_BASE_PATH || pathname.startsWith(`${MT_BASE_PATH}/`)) {
    requestHeaders.set("x-mt-lang", mtLanguageFromPath(pathname).code);
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // X-Request-Id for distributed tracing
  response.headers.set("X-Request-Id", requestId);

  // x-pathname — lets server component layouts detect current path (e.g. portal login bypass)
  response.headers.set("x-pathname", pathname);

  // Security headers (supplement next.config.ts)
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // Content security policy in report-only mode: breaks nothing, and the browser console lists what a strict policy would block
  response.headers.set("Content-Security-Policy-Report-Only", CSP_REPORT_ONLY);
  // search results typed by a person stay out of Google, while their links are still followed
  if (SEARCH_PAGES.has(pathname) && (req.nextUrl.searchParams.has("q") || req.nextUrl.searchParams.has("query"))) {
    response.headers.set("X-Robots-Tag", "noindex, follow");
  }
  // "?book=1" / "?contact=1" only open a popup on a profile; Google was indexing them as copies of the
  // profile (and visitors landed on a booking window). Kept out of the index; the clean address stays.
  if (/^\/(hospitals|doctors|treatments)\//.test(pathname) && (req.nextUrl.searchParams.has("book") || req.nextUrl.searchParams.has("contact"))) {
    response.headers.set("X-Robots-Tag", "noindex, follow");
  }
  response.headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self), payment=(self)");

  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.png|logo.svg|robots.txt|sitemap.xml).*)",
  ],
};
