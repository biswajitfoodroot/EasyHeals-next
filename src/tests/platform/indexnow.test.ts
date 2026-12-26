import { afterEach, describe, expect, it, vi } from "vitest";

import { changedUrls, indexNowKey, submitToIndexNow } from "@/lib/indexnow";

afterEach(() => vi.unstubAllEnvs());

describe("IndexNow", () => {
  const now = Date.now();
  const records = {
    hospitals: [{ slug: "a-hospital", changed: new Date(now - 3600_000) }, { slug: "old-hospital", changed: new Date(now - 90 * 3600_000) }],
    doctors: [{ slug: "dr-new", changed: new Date(now - 1000) }, { slug: "dr-unknown", changed: null }],
  };

  it("lists only pages changed since the cut-off", () => {
    const urls = changedUrls(records, new Date(now - 26 * 3600_000));
    expect(urls).toEqual([expect.stringMatching(/\/hospitals\/a-hospital$/), expect.stringMatching(/\/doctors\/dr-new$/)]);
  });

  it("sends nothing without a valid key or without pages", async () => {
    const send = vi.fn();
    vi.stubEnv("INDEXNOW_KEY", "");
    expect(indexNowKey()).toBeNull();
    expect(await submitToIndexNow(["https://easyheals.com/x"], send as never)).toBeNull();
    vi.stubEnv("INDEXNOW_KEY", "abcd1234efgh");
    expect(await submitToIndexNow([], send as never)).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("posts the key, its location and the pages", async () => {
    vi.stubEnv("INDEXNOW_KEY", "abcd1234efgh");
    const send = vi.fn().mockResolvedValue({ status: 200 });
    expect(await submitToIndexNow(["https://easyheals.com/doctors/x"], send as never)).toBe(200);
    const body = JSON.parse((send.mock.calls[0][1] as { body: string }).body);
    expect(body).toMatchObject({ key: "abcd1234efgh", urlList: ["https://easyheals.com/doctors/x"] });
    expect(body.keyLocation).toMatch(/\/api\/indexnow\/key$/);
  });
});
