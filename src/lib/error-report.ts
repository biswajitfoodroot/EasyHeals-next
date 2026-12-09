/**
 * Error alerts (plan item 32). Builds a small, PHI-safe report of a server error: no query string, no
 * request body, and digits and email addresses in the message are masked. Sent to ERROR_WEBHOOK_URL
 * (a Slack-style incoming webhook) when set; with no URL nothing leaves the server.
 */
export type ErrorReport = { text: string; path: string; method: string; digest?: string; name: string };

const MAX_MESSAGE = 200;

export function maskMessage(message: string): string {
  return message
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/\d{4,}/g, "[number]")
    .slice(0, MAX_MESSAGE);
}

export function buildErrorReport(
  error: { name?: string; message?: string; digest?: string },
  request: { path?: string; method?: string },
): ErrorReport {
  const path = (request.path ?? "unknown").split("?")[0].slice(0, 200);
  const method = request.method ?? "GET";
  const name = error.name ?? "Error";
  const text = `EasyHeals server error: ${method} ${path}\n${name}: ${maskMessage(error.message ?? "")}${error.digest ? `\ndigest ${error.digest}` : ""}`;
  return { text, path, method, digest: error.digest, name };
}

const recent = new Map<string, number>();
const REPEAT_WINDOW_MS = 10 * 60 * 1000;

/** The same error (by digest, or by path and name) alerts once per ten minutes. */
export function shouldAlert(report: ErrorReport, now = Date.now()): boolean {
  const key = report.digest ?? `${report.path}:${report.name}`;
  const last = recent.get(key);
  if (last !== undefined && now - last < REPEAT_WINDOW_MS) return false;
  if (recent.size > 500) recent.clear();
  recent.set(key, now);
  return true;
}

export async function sendErrorReport(report: ErrorReport, url = process.env.ERROR_WEBHOOK_URL): Promise<boolean> {
  if (!url || !shouldAlert(report)) return false;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: report.text }),
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
