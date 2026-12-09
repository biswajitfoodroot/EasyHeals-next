/** Rate limits (plan 21, 26) and the robots rules for AI crawlers (plan 19). */
import { describe, expect, it } from "vitest";

import robots from "@/app/robots";
import { callerId, isRateLimited } from "@/lib/security/rate-limit";

describe("rate limit", () => {
  const counter = () => { let n = 0; return async () => ++n; };

  it("lets a caller make the allowed number of requests, then stops the next", async () => {
    const incr = counter();
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) results.push(await isRateLimited("c1", "search", 3, 60, incr));
    expect(results).toEqual([false, false, false, true]);
  });

  it("never blocks anyone when the counter is unavailable", async () => {
    expect(await isRateLimited("c1", "search", 1, 60, async () => null)).toBe(false);
  });

  it("tells callers apart by a hashed address, never storing the address itself", () => {
    const a = callerId({ headers: new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }) });
    const b = callerId({ headers: new Headers({ "x-forwarded-for": "203.0.113.6" }) });
    expect(a).not.toBe(b);
    expect(a).not.toContain("203");
    expect(a).toHaveLength(16);
  });
});

describe("robots", () => {
  const rules = robots().rules as { userAgent: string | string[]; allow?: string; disallow?: string[] }[];

  it("welcomes the AI crawlers on the public site and keeps every private area closed to all", () => {
    const ai = rules.find((r) => Array.isArray(r.userAgent) && r.userAgent.includes("GPTBot"))!;
    for (const bot of ["GPTBot", "ChatGPT-User", "PerplexityBot", "ClaudeBot", "Google-Extended"]) expect(ai.userAgent).toContain(bot);
    for (const rule of rules) {
      expect(rule.allow).toBe("/");
      for (const path of ["/admin", "/dashboard", "/portal", "/provider-management"]) expect(rule.disallow).toContain(path);
    }
  });
});
