import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { ENCRYPTION_KEY: "test-key-for-verify-tokens-0123456789" } }));

import { MT_UPLOAD_MAX_BYTES, safeUploadName, sniffUpload } from "@/lib/medical-tourism/uploads";

describe("phone verification token", () => {
  let mod: typeof import("@/lib/medical-tourism/server/phone-verify");
  beforeAll(async () => { mod = await import("@/lib/medical-tourism/server/phone-verify"); });

  it("accepts the token for the same number within the hour", () => {
    const token = mod.issueVerifyToken("hash-a", 1_000);
    expect(mod.checkVerifyToken(token, "hash-a", 2_000)).toBe(true);
  });
  it("rejects another number, an expired token, a missing token and a tampered one", () => {
    const token = mod.issueVerifyToken("hash-a", 1_000);
    expect(mod.checkVerifyToken(token, "hash-b", 2_000)).toBe(false);
    expect(mod.checkVerifyToken(token, "hash-a", 1_000 + mod.MT_VERIFY_TTL_MS + 1)).toBe(false);
    expect(mod.checkVerifyToken(undefined, "hash-a", 2_000)).toBe(false);
    const [expires, sig] = token.split(".");
    expect(mod.checkVerifyToken(`${Number(expires) + 99999}.${sig}`, "hash-a", 2_000)).toBe(false);
    expect(mod.checkVerifyToken("garbage", "hash-a", 2_000)).toBe(false);
  });
});

describe("upload rules", () => {
  it("reads the real type from the first bytes", () => {
    expect(sniffUpload(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))?.ext).toBe("pdf");
    expect(sniffUpload(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe("jpg");
    expect(sniffUpload(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.ext).toBe("png");
    expect(sniffUpload(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))?.ext).toBe("webp");
  });
  it("refuses programs and scripts however they are named", () => {
    expect(sniffUpload(new TextEncoder().encode("<script>alert(1)</script>"))).toBeNull();
    expect(sniffUpload(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
    expect(sniffUpload(new Uint8Array([]))).toBeNull();
  });
  it("cleans the file name and uses the true extension", () => {
    expect(safeUploadName("..\..\evil<name>.exe", "pdf")).toBe("evilname.pdf");
    expect(safeUploadName("", "jpg")).toBe("prescription.jpg");
    expect(safeUploadName("Dr Rao report 2026.png", "png")).toBe("Dr Rao report 2026.png");
  });
  it("limits files to 5 MB", () => {
    expect(MT_UPLOAD_MAX_BYTES).toBe(5 * 1024 * 1024);
  });
});
