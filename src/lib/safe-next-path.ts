/**
 * A "next" address from the browser is only followed when it stays on this site:
 * it must start with a single "/" ("//host" and "/\\host" would leave the site).
 */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
