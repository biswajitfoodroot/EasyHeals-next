import { fetch as defaultFetch } from "cross-fetch";

/**
 * Turso is reached over HTTP, and Vercel functions sometimes get "socket hang up" (ECONNRESET)
 * on a connection that went stale. One dropped connection should not fail a whole page.
 *
 * Only READ-ONLY requests are retried: if a write lost its connection we cannot know whether
 * it ran, so a retry could save the same row twice. Those errors are still thrown.
 */
type FetchFn = (input: any, init?: any) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const WRITE_WORDS = /\b(insert|update|delete|replace|create|drop|alter|vacuum|begin|commit|rollback|attach|detach)\b/i;
const TRANSIENT = /(ECONNRESET|ETIMEDOUT|ECONNREFUSED|EPIPE|EAI_AGAIN|socket hang up|network|fetch failed|other side closed)/i;
const MAX_ATTEMPTS = 3;

function describe(err: unknown): string {
  const e = err as { message?: string; code?: string; cause?: unknown } | undefined;
  return `${e?.code ?? ""} ${e?.message ?? ""} ${e?.cause ? describe(e.cause) : ""}`;
}

export const isTransientNetworkError = (err: unknown) => TRANSIENT.test(describe(err));

export const isReadOnlyBody = (body: string) => !WRITE_WORDS.test(body);

export function createRetryingFetch(base: FetchFn = defaultFetch as FetchFn, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): FetchFn {
  return async (input, init) => {
    // the request body is read once, here, to decide whether a retry is safe
    let readOnly = false;
    const canClone = input && typeof input !== "string" && typeof input.clone === "function";
    if (canClone) {
      try {
        readOnly = isReadOnlyBody(await input.clone().text());
      } catch {
        readOnly = false;
      }
    }

    for (let attempt = 1; ; attempt++) {
      try {
        return await base(canClone ? input.clone() : input, init);
      } catch (err) {
        if (!readOnly || attempt >= MAX_ATTEMPTS || !isTransientNetworkError(err)) throw err;
        await wait(120 * attempt);
      }
    }
  };
}
