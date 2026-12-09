import { describe, it, expect } from "vitest";
import { buildErrorReport, maskMessage, shouldAlert } from "@/lib/error-report";

describe("error alerts", () => {
  it("masks emails and long numbers and drops the query string", () => {
    const r = buildErrorReport({ name: "TypeError", message: "bad phone 9876543210 for a@b.com" }, { path: "/api/x?phone=9876543210", method: "POST" });
    expect(r.text).not.toMatch(/9876543210|a@b\.com/);
    expect(r.path).toBe("/api/x");
    expect(r.text).toContain("POST /api/x");
  });
  it("caps the message length", () => {
    expect(maskMessage("x".repeat(500)).length).toBe(200);
  });
  it("alerts once per window for the same error", () => {
    const r = buildErrorReport({ name: "E", message: "m", digest: "d-unique-1" }, { path: "/p" });
    expect(shouldAlert(r, 1000)).toBe(true);
    expect(shouldAlert(r, 2000)).toBe(false);
    expect(shouldAlert(r, 1000 + 11 * 60 * 1000)).toBe(true);
  });
});
