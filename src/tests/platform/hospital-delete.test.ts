/** Deleting a hospital with a choice for everything linked to it, on a scratch database with foreign keys on. */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { deleteHospital, previewHospitalDelete } from "@/lib/hospital-delete";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  for (const statement of [
    "PRAGMA foreign_keys = ON",
    "CREATE TABLE hospitals (id TEXT PRIMARY KEY, name TEXT)",
    "CREATE TABLE doctors (id TEXT PRIMARY KEY, hospital_id TEXT REFERENCES hospitals(id))",
    "CREATE TABLE doctor_hospital_affiliations (id TEXT PRIMARY KEY, doctor_id TEXT, hospital_id TEXT REFERENCES hospitals(id), UNIQUE (doctor_id, hospital_id))",
    "CREATE TABLE hospital_listing_packages (id TEXT PRIMARY KEY, hospital_id TEXT REFERENCES hospitals(id))",
    "CREATE TABLE hospital_accounts (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id))",
    "CREATE TABLE appointments (id TEXT PRIMARY KEY, hospital_id TEXT REFERENCES hospitals(id))",
    "CREATE TABLE agreements (id TEXT PRIMARY KEY, hospital_id TEXT REFERENCES hospitals(id) ON DELETE CASCADE)",
    "CREATE TABLE invoices (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id))",
    "CREATE TABLE opd_tokens (id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES hospitals(id), token_number INTEGER, status TEXT)",
    "CREATE TABLE hospital_subscriptions (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id))",
    "CREATE TABLE subscription_usage (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id), subscription_id TEXT NOT NULL REFERENCES hospital_subscriptions(id))",
    "CREATE TABLE mt_price_ranges (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL)",
    "CREATE TABLE mt_enquiries (id TEXT PRIMARY KEY, hospital_id TEXT, hospital_name TEXT)",
  ]) await client.execute(statement);
  await db.run(sql`INSERT INTO hospitals VALUES ('h1', 'Vijaya'), ('h2', 'Crest'), ('h3', 'Other')`);
});

const count = async (table: string, where = "1=1") => (await db.all(sql.raw(`SELECT COUNT(*) n FROM ${table} WHERE ${where}`)))[0].n;

describe("what is linked, and the choices", () => {
  it("lists each kind with its count, its allowed choices and a safe default", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1'), ('d2', 'h1')`);
    await db.run(sql`INSERT INTO hospital_accounts VALUES ('acc1', 'h1')`);
    await db.run(sql`INSERT INTO appointments VALUES ('apt1', 'h1')`);
    await db.run(sql`INSERT INTO agreements VALUES ('ag1', 'h1')`);
    await db.run(sql`INSERT INTO invoices VALUES ('inv1', 'h1')`);
    const { groups } = await previewHospitalDelete(db, "h1");
    const by = Object.fromEntries(groups.map((g) => [g.table, g]));
    expect(by.doctors).toMatchObject({ count: 2, defaultAction: "unlink", options: ["unlink", "move"] });
    expect(by.hospital_accounts).toMatchObject({ count: 1, defaultAction: "delete", options: ["move", "delete"] });
    expect(by.appointments).toMatchObject({ defaultAction: "unlink", options: ["unlink", "move"] });
    expect(by.agreements).toMatchObject({ defaultAction: "delete", options: ["unlink", "move", "delete"] });
    // a required link cannot be cleared and is not the hospital's own record: it can only move
    expect(by.invoices).toMatchObject({ defaultAction: "move", options: ["move"] });
  });

  it("reports nothing for a hospital with no links", async () => {
    expect(await previewHospitalDelete(db, "h3")).toEqual({ groups: [] });
  });
});

describe("queue tokens and every other trace of the hospital", () => {
  it("offers OPD tokens for deletion with the hospital, and preselects it", async () => {
    await db.run(sql`INSERT INTO opd_tokens VALUES ('t1', 'h1', 7, 'waiting'), ('t2', 'h1', 8, 'done')`);
    const { groups } = await previewHospitalDelete(db, "h1");
    expect(groups[0]).toMatchObject({ table: "opd_tokens", count: 2, label: "OPD tokens", defaultAction: "delete", options: ["move", "delete"] });
    expect(groups[0].samples).toEqual(["Token 7 · waiting", "Token 8 · done"]);
  });

  it("finds records that point at the hospital without a declared link, so nothing is left orphaned", async () => {
    await db.run(sql`INSERT INTO mt_price_ranges VALUES ('pr1', 'h1')`);
    await db.run(sql`INSERT INTO mt_enquiries VALUES ('en1', 'h1', 'Vijaya')`);
    const { groups } = await previewHospitalDelete(db, "h1");
    const by = Object.fromEntries(groups.map((g) => [g.table, g]));
    expect(by.mt_price_ranges).toMatchObject({ defaultAction: "delete" });
    expect(by.mt_enquiries).toMatchObject({ defaultAction: "unlink", options: ["unlink", "move"] }); // the enquiry is kept
    const result = await deleteHospital(db, "h1", { "mt_price_ranges.hospital_id": "delete", "mt_enquiries.hospital_id": "unlink" });
    expect(result).toEqual({ ok: true });
    expect(await count("mt_price_ranges")).toBe(0);
    expect(await count("mt_enquiries", "hospital_id IS NULL AND hospital_name = 'Vijaya'")).toBe(1);
  });

  it("deletes records that point at each other in one go, whatever the order", async () => {
    await db.run(sql`INSERT INTO hospital_subscriptions VALUES ('s1', 'h1')`);
    await db.run(sql`INSERT INTO subscription_usage VALUES ('u1', 'h1', 's1')`);
    await db.run(sql`INSERT INTO opd_tokens VALUES ('t1', 'h1', 1, 'waiting')`);
    const result = await deleteHospital(db, "h1", { "hospital_subscriptions.hospital_id": "delete", "subscription_usage.hospital_id": "delete", "opd_tokens.provider_id": "delete" });
    expect(result).toEqual({ ok: true });
    expect(await count("hospitals", "id = 'h1'")).toBe(0);
    expect(await count("subscription_usage")).toBe(0);
  });
});

describe("deleting with choices", () => {
  it("unlink and delete: clears the doctors' pointer (doctors stay) and deletes the hospital's own records", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1'), ('d2', 'h1'), ('d3', 'h2')`);
    await db.run(sql`INSERT INTO doctor_hospital_affiliations VALUES ('a1', 'd1', 'h1')`);
    await db.run(sql`INSERT INTO hospital_listing_packages VALUES ('p1', 'h1')`);
    const result = await deleteHospital(db, "h1", { "doctors.hospital_id": "unlink", "doctor_hospital_affiliations.hospital_id": "delete", "hospital_listing_packages.hospital_id": "delete" });
    expect(result).toEqual({ ok: true });
    expect(await count("hospitals", "id = 'h1'")).toBe(0);
    expect(await count("doctors")).toBe(3);
    expect(await count("doctors", "hospital_id IS NULL")).toBe(2);
    expect(await count("doctors", "hospital_id = 'h2'")).toBe(1);
    expect(await count("doctor_hospital_affiliations")).toBe(0);
  });

  it("move: points the records at another hospital", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1'), ('d2', 'h1')`);
    await db.run(sql`INSERT INTO invoices VALUES ('inv1', 'h1')`);
    const result = await deleteHospital(db, "h1", { "doctors.hospital_id": "move", "invoices.hospital_id": "move" }, "h3");
    expect(result).toEqual({ ok: true });
    expect(await count("doctors", "hospital_id = 'h3'")).toBe(2);
    expect(await count("invoices", "hospital_id = 'h3'")).toBe(1);
    expect(await count("hospitals", "id = 'h1'")).toBe(0);
  });

  it("asks for a choice for every kind of record, and changes nothing until all are given", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1')`);
    await db.run(sql`INSERT INTO appointments VALUES ('apt1', 'h1')`);
    const result = await deleteHospital(db, "h1", { "doctors.hospital_id": "unlink" });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/appointments/i);
    expect(await count("hospitals", "id = 'h1'")).toBe(1);
    expect(await count("doctors", "hospital_id = 'h1'")).toBe(1);
  });

  it("refuses a choice that is not allowed (deleting appointments, clearing a required link)", async () => {
    await db.run(sql`INSERT INTO appointments VALUES ('apt1', 'h1')`);
    expect((await deleteHospital(db, "h1", { "appointments.hospital_id": "delete" })).ok).toBe(false);
    await db.run(sql`INSERT INTO invoices VALUES ('inv1', 'h2')`);
    expect((await deleteHospital(db, "h2", { "invoices.hospital_id": "unlink" })).ok).toBe(false);
    expect(await count("appointments")).toBe(1);
  });

  it("needs a real, different hospital to move to", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1')`);
    const choices = { "doctors.hospital_id": "move" as const };
    expect((await deleteHospital(db, "h1", choices)).ok).toBe(false);
    expect((await deleteHospital(db, "h1", choices, "h1")).ok).toBe(false);
    expect((await deleteHospital(db, "h1", choices, "nope")).ok).toBe(false);
    expect(await count("hospitals", "id = 'h1'")).toBe(1);
  });

  it("all or nothing: a move that would duplicate a record undoes everything", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1')`);
    await db.run(sql`INSERT INTO doctor_hospital_affiliations VALUES ('a1', 'd1', 'h1'), ('a2', 'd1', 'h3')`); // d1 is already at h3
    const result = await deleteHospital(db, "h1", { "doctors.hospital_id": "unlink", "doctor_hospital_affiliations.hospital_id": "move" }, "h3");
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/already has the same/);
    expect(await count("hospitals", "id = 'h1'")).toBe(1);
    expect(await count("doctors", "hospital_id = 'h1'")).toBe(1); // the unlink was undone too
  });
});
