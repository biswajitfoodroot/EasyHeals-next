/** Deleting a hospital from the admin screen, on a scratch database with foreign keys on. */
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
    "CREATE TABLE doctor_hospital_affiliations (id TEXT PRIMARY KEY, doctor_id TEXT, hospital_id TEXT REFERENCES hospitals(id))",
    "CREATE TABLE hospital_listing_packages (id TEXT PRIMARY KEY, hospital_id TEXT REFERENCES hospitals(id))",
    "CREATE TABLE hospital_accounts (id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id))",
    "CREATE TABLE appointments (id TEXT PRIMARY KEY, hospital_id TEXT REFERENCES hospitals(id))",
  ]) await client.execute(statement);
  await db.run(sql`INSERT INTO hospitals VALUES ('h1', 'Vijaya'), ('h2', 'Crest'), ('h3', 'Busy')`);
});

const count = async (table: string, where = "1=1") => (await db.all(sql.raw(`SELECT COUNT(*) n FROM ${table} WHERE ${where}`)))[0].n;

describe("what a delete would touch (shown before anything is deleted)", () => {
  it("counts doctors to unlink, records that go with it, and records that block it", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1'), ('d2', 'h1')`);
    await db.run(sql`INSERT INTO doctor_hospital_affiliations VALUES ('a1', 'd1', 'h1')`);
    await db.run(sql`INSERT INTO hospital_accounts VALUES ('acc1', 'h1')`);
    await db.run(sql`INSERT INTO appointments VALUES ('apt1', 'h1'), ('apt2', 'h1')`);
    const preview = await previewHospitalDelete(db, "h1");
    expect(preview.unlinkedDoctors).toBe(2);
    expect(preview.alsoDeleted).toEqual([{ label: "doctor hospital affiliations", count: 1 }]);
    expect(preview.blockers).toEqual(expect.arrayContaining([{ label: "hospital accounts", count: 1 }, { label: "appointments", count: 2 }]));
  });

  it("reports nothing for a hospital with no links", async () => {
    expect(await previewHospitalDelete(db, "h3")).toEqual({ unlinkedDoctors: 0, alsoDeleted: [], blockers: [] });
  });
});

describe("deleting a hospital", () => {
  it("removes the hospital and clears its doctors' main-hospital pointer, keeping the doctors", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h1'), ('d2', 'h1'), ('d3', 'h2')`);
    await db.run(sql`INSERT INTO doctor_hospital_affiliations VALUES ('a1', 'd1', 'h1')`);
    await db.run(sql`INSERT INTO hospital_listing_packages VALUES ('p1', 'h1')`);
    const result = await deleteHospital(db, "h1");
    expect(result).toEqual({ ok: true, unlinkedDoctors: 2 });
    expect(await count("hospitals", "id = 'h1'")).toBe(0);
    expect(await count("doctors")).toBe(3); // nobody deleted
    expect(await count("doctors", "hospital_id IS NULL")).toBe(2);
    expect(await count("doctors", "hospital_id = 'h2'")).toBe(1); // another hospital's doctor untouched
    expect(await count("doctor_hospital_affiliations")).toBe(0);
    expect(await count("hospital_listing_packages")).toBe(0);
  });

  it("refuses a hospital with a sign-in account, and changes nothing", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h2')`);
    await db.run(sql`INSERT INTO hospital_accounts VALUES ('acc1', 'h2')`);
    const result = await deleteHospital(db, "h2");
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/1 sign-in account/);
    expect(await count("hospitals", "id = 'h2'")).toBe(1);
    expect(await count("doctors", "hospital_id = 'h2'")).toBe(1);
  });

  it("refuses a hospital still used by appointments, undoing everything, with a clear reason", async () => {
    await db.run(sql`INSERT INTO doctors VALUES ('d1', 'h3')`);
    await db.run(sql`INSERT INTO hospital_listing_packages VALUES ('p1', 'h3')`);
    await db.run(sql`INSERT INTO appointments VALUES ('apt1', 'h3')`);
    const result = await deleteHospital(db, "h3");
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/Mark it inactive/);
    // all or nothing: the package and the doctor's pointer are still there
    expect(await count("hospitals", "id = 'h3'")).toBe(1);
    expect(await count("hospital_listing_packages")).toBe(1);
    expect(await count("doctors", "hospital_id = 'h3'")).toBe(1);
  });
});
