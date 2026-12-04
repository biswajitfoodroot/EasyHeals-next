/** Sign-in codes (action register A2–A4): limits, wrong tries and expiry, on a real SQLite table. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { otpVerifications } from "@/db/schema";
import { MAX_SENDS, issueCode, normalisePhone, retireCode, verifyCode } from "@/lib/sign-in/codes";

// the table as production had it before Phase 1, then the Phase 1 patch on top
const BEFORE_PATCH = `CREATE TABLE otp_verifications (
  id TEXT PRIMARY KEY NOT NULL, phone TEXT, phone_hash TEXT NOT NULL, otp_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL, used_at INTEGER, channel TEXT, created_at INTEGER DEFAULT (unixepoch() * 1000)
)`;
const PATCH = readFileSync(join(process.cwd(), "drizzle/patches/0001_otp_attempts.sql"), "utf8")
  .split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);

let db: ReturnType<typeof drizzle>;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  await client.execute(BEFORE_PATCH);
  for (const statement of PATCH) await client.execute(statement);
  db = drizzle(client);
});

const NOW = new Date("2026-12-03T10:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const issue = (at = NOW, purpose: "patient_login" | "hospital_signup" = "patient_login") =>
  issueCode(db, { phoneHash: "hash-a", purpose, channel: "whatsapp" }, at);
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

describe("phone numbers", () => {
  it("accepts any country in international form and Indian mobiles typed without a code", () => {
    expect(normalisePhone("+91 98765 43210")).toBe("+919876543210");
    expect(normalisePhone("98765 43210")).toBe("+919876543210");
    expect(normalisePhone("098765-43210")).toBe("+919876543210");
    expect(normalisePhone("+254 712 345678")).toBe("+254712345678");
    expect(normalisePhone("00 880 1712 345678")).toBe("+8801712345678");
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("+0 1234567")).toBeNull();
  });
});

describe("codes", () => {
  it("stores only a hash and accepts the right code once", async () => {
    const { code } = await issue();
    const [row] = await db.select().from(otpVerifications);
    expect(row.otpHash).not.toContain(code);
    expect(row).toMatchObject({ purpose: "patient_login", channel: "whatsapp", attempts: 0 });
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code }, later(1))).resolves.toBeUndefined();
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code }, later(1))).rejects.toMatchObject({ code: "AUTH_OTP_EXPIRED" });
  });

  it("counts wrong tries and retires the code at five, even for the right code afterwards", async () => {
    const { code } = await issue();
    for (const left of [4, 3, 2, 1]) {
      await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code: wrong(code) }, later(1)))
        .rejects.toMatchObject({ code: "AUTH_INVALID_TOKEN", userMessage: expect.stringContaining(`${left} tr`) });
    }
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code: wrong(code) }, later(1)))
      .rejects.toMatchObject({ code: "RATE_OTP_FLOOD", statusCode: 429 });
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code }, later(1)))
      .rejects.toMatchObject({ code: "AUTH_OTP_EXPIRED" });
  });

  it("refuses a code after 10 minutes", async () => {
    const { code } = await issue();
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code }, later(11)))
      .rejects.toMatchObject({ code: "AUTH_OTP_EXPIRED" });
  });

  it("allows three codes per number and purpose in ten minutes, without Redis", async () => {
    for (let i = 0; i < MAX_SENDS; i++) await issue(later(i));
    await expect(issue(later(3))).rejects.toMatchObject({ code: "RATE_OTP_FLOOD", statusCode: 429 });
    await expect(issue(later(3), "hospital_signup")).resolves.toMatchObject({ code: expect.stringMatching(/^\d{6}$/) });
    await expect(issue(later(11))).resolves.toBeDefined();
  });

  it("makes an earlier code stop working when a new one is sent", async () => {
    const first = await issue();
    const second = await issue(later(1));
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code: first.code }, later(2)))
      .rejects.toBeDefined();
    if (first.code !== second.code) {
      await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code: second.code }, later(2))).resolves.toBeUndefined();
    }
  });

  it("keeps purposes apart and retires an undelivered code", async () => {
    const login = await issue();
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "hospital_signup", code: login.code }, later(1)))
      .rejects.toMatchObject({ code: "AUTH_OTP_EXPIRED" });
    await retireCode(db, login.id, later(1));
    await expect(verifyCode(db, { phoneHash: "hash-a", purpose: "patient_login", code: login.code }, later(1)))
      .rejects.toMatchObject({ code: "AUTH_OTP_EXPIRED" });
  });
});
