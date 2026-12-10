export const BASE = "/api/admin/onboarding";

export async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(`${BASE}${path}`, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body && !form ? { "Content-Type": "application/json" } : undefined,
    body: body ? (form ? (body as FormData) : JSON.stringify(body)) : undefined,
  });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !json) throw new Error(json?.error ?? `Request failed (${response.status})`);
  return json;
}

export const day = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
