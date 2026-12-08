/** A patient's phone number: needed to book, saved after confirmation, and earlier stuck requests go back in the queue. */
import { createClient } from "@libsql/client";
import { getTableColumns, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // throwaway test values, never used outside this file
  process.env.ENCRYPTION_KEY = "11".repeat(32);
  process.env.PHONE_SALT = "test-salt";
});

import { outboxEvents, patients } from "@/db/schema";
import { patientHasValidPhone, phoneHeldByOther, savePatientPhone } from "@/lib/patient-phone";
import { encryptPhone, hashPhone } from "@/lib/security/encryption";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  for (const table of [patients, outboxEvents]) {
    const columns = Object.values(getTableColumns(table)).map((c) => `"${c.name}"`);
    await client.execute(`CREATE TABLE ${getTableName(table)} (${columns.join(", ")})`);
  }
  // a Google patient with no phone, a WhatsApp patient who has one, and a patient with an unreadable value
  await db.run(sql`INSERT INTO patients (id, phone_hash, google_name) VALUES ('google', 'g-hash', 'Asha')`);
  await db.run(sql`INSERT INTO patients (id, phone_hash, phone_encrypted) VALUES ('whatsapp', ${hashPhone("+919811111111")}, ${encryptPhone("+919811111111")})`);
  await db.run(sql`INSERT INTO patients (id, phone_hash, phone_encrypted) VALUES ('broken', 'b-hash', 'not-a-real-ciphertext')`);
});

describe("does the patient have a number to be reached on", () => {
  it("yes for a saved number", async () => {
    expect(await patientHasValidPhone(db, "whatsapp")).toBe(true);
  });
  it("no for a Google patient who never added one", async () => {
    expect(await patientHasValidPhone(db, "google")).toBe(false);
  });
  it("no when the saved value cannot be read back, and for an unknown patient", async () => {
    expect(await patientHasValidPhone(db, "broken")).toBe(false);
    expect(await patientHasValidPhone(db, "nobody")).toBe(false);
  });
});

describe("saving a confirmed number", () => {
  it("stores it, so the patient can now book", async () => {
    const result = await savePatientPhone(db, "google", "98765 43210");
    expect(result).toMatchObject({ ok: true, phone: "+919876543210" });
    expect(await patientHasValidPhone(db, "google")).toBe(true);
  });

  it("refuses something that is not a phone number", async () => {
    expect(await savePatientPhone(db, "google", "12")).toEqual({ ok: false, reason: "invalid" });
    expect(await patientHasValidPhone(db, "google")).toBe(false);
  });

  it("refuses a number that belongs to another account, and changes nothing", async () => {
    expect(await phoneHeldByOther(db, "google", "+919811111111")).toBe(true);
    expect(await savePatientPhone(db, "google", "+91 98111 11111")).toEqual({ ok: false, reason: "in_use" });
    expect(await patientHasValidPhone(db, "google")).toBe(false);
  });

  it("the account's own number is not 'held by another'", async () => {
    expect(await phoneHeldByOther(db, "whatsapp", "+919811111111")).toBe(false);
  });

  it("puts the patient's earlier failed requests back in the queue, and only theirs", async () => {
    const event = (id: string, status: string, patientId: string, topic = "appointment.created") =>
      db.run(sql`INSERT INTO outbox_events (id, topic, payload, status, retry_count, available_at, created_at) VALUES (${id}, ${topic}, ${JSON.stringify({ appointmentId: id, patientId })}, ${status}, 0, 1000, 1000)`);
    await event("e1", "failed", "google");
    await event("e2", "failed", "google", "lead.created");
    await event("e3", "failed", "whatsapp");
    await event("e4", "processed", "google");
    const result = await savePatientPhone(db, "google", "+919876543210");
    expect(result).toMatchObject({ ok: true, requeued: 2 });
    const status = async (id: string) => (await db.select().from(outboxEvents).where(sql`id = ${id}`))[0].status;
    expect(await status("e1")).toBe("pending");
    expect(await status("e2")).toBe("pending");
    expect(await status("e3")).toBe("failed"); // another patient's request is not touched
    expect(await status("e4")).toBe("processed");
  });
});
