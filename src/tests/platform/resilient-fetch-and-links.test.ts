import { describe, expect, it, vi } from "vitest";

import { createRetryingFetch, isReadOnlyBody, isTransientNetworkError } from "@/db/resilient-fetch";
import { legacySearchPhrase } from "@/lib/legacy-links";
import { safeNextPath } from "@/lib/safe-next-path";

/** A stand-in for a request: the wrapper only needs clone() and text(). */
const fakeRequest = (body: string) => {
  const make = (): { clone: () => unknown; text: () => Promise<string> } => ({ clone: make, text: async () => body });
  return make();
};
const reset = () => Object.assign(new Error("request failed, reason: socket hang up"), { code: "ECONNRESET" });
const noWait = async () => {};

describe("database retry on dropped connections", () => {
  it("recognises read-only and write bodies", () => {
    expect(isReadOnlyBody('{"sql":"select \\"id\\" from \\"doctors\\" where updated_at > ?"}')).toBe(true);
    expect(isReadOnlyBody('{"sql":"insert into leads values (?)"}')).toBe(false);
    expect(isReadOnlyBody('{"sql":"UPDATE doctors SET city = ?"}')).toBe(false);
  });

  it("recognises transient network errors, including a nested cause", () => {
    expect(isTransientNetworkError(reset())).toBe(true);
    expect(isTransientNetworkError(new Error("outer", { cause: reset() }))).toBe(true);
    expect(isTransientNetworkError(new Error("SQLITE_CONSTRAINT: unique"))).toBe(false);
  });

  it("retries a read after a reset and returns the later answer", async () => {
    const base = vi.fn().mockRejectedValueOnce(reset()).mockRejectedValueOnce(reset()).mockResolvedValue({ ok: true });
    const result = await createRetryingFetch(base, noWait)(fakeRequest('{"sql":"select 1"}'));
    expect(result).toEqual({ ok: true });
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("gives up after three tries", async () => {
    const base = vi.fn().mockRejectedValue(reset());
    await expect(createRetryingFetch(base, noWait)(fakeRequest('{"sql":"select 1"}'))).rejects.toThrow("socket hang up");
    expect(base).toHaveBeenCalledTimes(3);
  });

  it("never retries a write", async () => {
    const base = vi.fn().mockRejectedValue(reset());
    await expect(createRetryingFetch(base, noWait)(fakeRequest('{"sql":"insert into leads values (?)"}'))).rejects.toThrow();
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("does not retry an error that is not a dropped connection", async () => {
    const base = vi.fn().mockRejectedValue(new Error("SQLITE_ERROR: no such table"));
    await expect(createRetryingFetch(base, noWait)(fakeRequest('{"sql":"select 1"}'))).rejects.toThrow("no such table");
    expect(base).toHaveBeenCalledTimes(1);
  });
});

describe("old-site links", () => {
  it("turns old slugs into a search phrase", () => {
    expect(legacySearchPhrase("Dr.-Abhishek-Bhargav")).toBe("Dr Abhishek Bhargav");
    expect(legacySearchPhrase("Dr-Rahul-Patil-(Neurosurgeon)")).toBe("Dr Rahul Patil");
    expect(legacySearchPhrase("Knee-Replacement")).toBe("Knee Replacement");
    expect(legacySearchPhrase("%E0%A6%95")).toBe("ক");
    expect(legacySearchPhrase("%E0%zz")).toBe("%E0%zz");
  });
});

describe("sign-in return address", () => {
  it("keeps addresses on this site", () => {
    expect(safeNextPath("/dashboard/appointments")).toBe("/dashboard/appointments");
    expect(safeNextPath("/hospitals?q=a")).toBe("/hospitals?q=a");
  });
  it("rejects addresses that leave the site", () => {
    expect(safeNextPath("//evil.example")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.example")).toBe("/dashboard");
    expect(safeNextPath("https://evil.example")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
    expect(safeNextPath("", "/x")).toBe("/x");
  });
});
