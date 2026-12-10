/** Runs the real SQL file and the services against a temporary in-memory database. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { getTableColumns, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // throwaway test values, never used outside this file
  process.env.ENCRYPTION_KEY = "11".repeat(32);
  process.env.PHONE_SALT = "test-salt";
});

import * as mt from "@/db/mt-schema";
import { hospitals } from "@/db/schema";
import { listProfiles, listPublicHospitals, listPublicPartners,listPublicPrices, partnerSchema, priceSchema, profileSchema, savePartner, savePrice, saveProfile } from "@/lib/medical-tourism/server/directory";
import { createEnquiry, enquirySchema, enquirySummary, getEnquiry, listEnquiries, updateEnquiry } from "@/lib/medical-tourism/server/enquiries";
import { createPartnerRequest, listPartnerRequests, partnerRequestSchema } from "@/lib/medical-tourism/server/partner-requests";

const migration = ["0001_medical_tourism.sql", "0002_crm_delivery.sql", "0003_enquiry_hospital.sql", "0004_enquiry_files.sql", "0005_phone_verified.sql", "0006_enquiry_message.sql"]
  .flatMap((file) => readFileSync(join(process.cwd(), "drizzle/mt", file), "utf8").split("--> statement-breakpoint"))
  .map((s) => s.trim()).filter(Boolean);

let db: ReturnType<typeof drizzle>;
let client: ReturnType<typeof createClient>;

beforeEach(async () => {
  client = createClient({ url: ":memory:" });
  await client.execute("CREATE TABLE hospital_network_terms (hospital_id TEXT PRIMARY KEY, domestic INTEGER, international INTEGER)");
  for (const statement of migration) await client.execute(statement);
  db = drizzle(client);
  // only the columns these services read from the existing hospitals table
  const columns = Object.values(getTableColumns(hospitals)).map((c) => `"${c.name}"`);
  await client.execute(`CREATE TABLE hospitals (${columns.join(", ")})`);
  // network membership: only the columns the network check reads
  await client.execute("CREATE TABLE provider_agreements (hospital_id TEXT, status TEXT, tier_code TEXT)");
});

/** A test hospital; in the EasyHeals network unless `network` is false. */
const addHospital = async (id: string, name: string, city: string, active = 1, network = true) => {
  await db.run(sql`INSERT INTO hospitals (id, name, slug, city, is_active, is_private) VALUES (${id}, ${name}, ${id}, ${city}, ${active}, 1)`);
  if (network) await db.run(sql`INSERT INTO provider_agreements (hospital_id, status, tier_code) VALUES (${id}, 'accepted', 'basic')`);
};

const NOW = new Date("2026-12-04T20:00:00Z"); // a Friday evening
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

const enquiry = (over: Record<string, unknown> = {}) =>
  enquirySchema.parse({ country: "kenya", treatment: "cardiac", phone: "+254 712 345-678", name: "Amina Test", channel: "whatsapp", consent: true, ...over });

describe("migration", () => {
  it("creates every table in the schema with the same columns", async () => {
    const tables = Object.values(mt).filter((value) => typeof value === "object");
    expect(tables.length).toBe(9);
    for (const table of tables) {
      const info = await client.execute(`PRAGMA table_info(${getTableName(table)})`);
      const inDatabase = info.rows.map((row) => String(row.name)).sort();
      expect(inDatabase).toEqual(Object.values(getTableColumns(table)).map((c) => c.name).sort());
    }
  });

  it("can be applied twice and only touches mt_ objects", async () => {
    for (const statement of migration) {
      try {
        await client.execute(statement);
      } catch (error) {
        // a column that is already there is the only acceptable complaint on a second run
        expect(statement).toMatch(/ADD COLUMN/);
        expect(String(error)).toMatch(/duplicate column/i);
      }
    }
    for (const statement of migration) {
      expect(statement.replace(/^--.*$/gm, "").trim()).toMatch(/^(CREATE (TABLE|INDEX|UNIQUE INDEX) IF NOT EXISTS mt_|ALTER TABLE mt_\w+ ADD COLUMN )/);
    }
  });
});

describe("enquiries", () => {
  it("requires consent, a valid number and an email for email replies", () => {
    expect(() => enquiry({ consent: false })).toThrow();
    expect(() => enquiry({ phone: "0712345678" })).toThrow();
    expect(() => enquiry({ channel: "email" })).toThrow();
    expect(enquiry().phone).toBe("+254712345678");
  });

  it("stores contact details encrypted and sets a 12 clock-hour deadline over a weekend", async () => {
    await createEnquiry(db, enquiry(), "ip1", NOW);
    const [row] = await db.select().from(mt.mtEnquiries);
    expect(JSON.stringify(row)).not.toContain("254712345678");
    expect(JSON.stringify(row)).not.toContain("Amina");
    expect(row.replyDueAt).toEqual(hours(12));
    const detail = await getEnquiry(db, row.id, NOW);
    expect(detail).toMatchObject({ name: "Amina Test", phone: "+254712345678", sla: "on_time" });
    expect(detail).not.toHaveProperty("phoneHash");
  });

  it("moves from on time to due soon to overdue until a person replies", async () => {
    await createEnquiry(db, enquiry(), "ip1", NOW);
    expect((await listEnquiries(db, { offset: 0 }, hours(7))).data[0].sla).toBe("on_time");
    expect((await listEnquiries(db, { offset: 0 }, hours(9))).data[0].sla).toBe("due_soon");
    expect((await enquirySummary(db, hours(13))).overdue).toBe(1);
    const [row] = await db.select().from(mt.mtEnquiries);
    await updateEnquiry(db, row.id, { markReplied: true, note: "Called the family" }, "user1", hours(13));
    const detail = await getEnquiry(db, row.id, hours(14));
    expect(detail.status).toBe("contacted");
    expect(detail.events.map((e) => e.type)).toEqual(["created", "replied", "note"]);
    expect(detail.events.at(-1)?.note).toBe("Called the family");
    expect((await enquirySummary(db, hours(14))).waiting).toBe(0);
  });

  it("does not duplicate a double submission", async () => {
    const first = await createEnquiry(db, enquiry(), "ip1", NOW);
    const second = await createEnquiry(db, enquiry(), "ip1", hours(0.05));
    expect(second).toEqual({ ref: first.ref, created: false });
    expect(await db.select().from(mt.mtEnquiries)).toHaveLength(1);
  });

  it("limits floods from one address and from one number", async () => {
    for (let i = 0; i < 5; i++) await createEnquiry(db, enquiry({ phone: `+25471234560${i}` }), "ip1", NOW);
    await expect(createEnquiry(db, enquiry({ phone: "+254712345699" }), "ip1", NOW)).rejects.toThrow(/limit/i);
    for (const [i, treatment] of ["cardiac", "cancer", "orthopaedics"].entries()) await createEnquiry(db, enquiry({ phone: "+447700900000", treatment }), `p${i}`, NOW);
    await expect(createEnquiry(db, enquiry({ phone: "+447700900000", treatment: "fertility" }), "p9", NOW)).rejects.toThrow(/limit/i);
  });

  it("never discards an enquiry with the hidden field filled; it holds it from the CRM", async () => {
    const result = await createEnquiry(db, enquiry({ website: "http://spam.example" }), "ip1", NOW, { queueForCrm: true });
    const [stored] = await db.select().from(mt.mtEnquiries);
    expect(stored.ref).toBe(result.ref);
    expect(await db.select().from(mt.mtCrmDeliveries)).toMatchObject([{ enquiryId: stored.id, state: "held" }]);
  });

  it("keeps a family member who enquires from the same number straight afterwards", async () => {
    const first = await createEnquiry(db, enquiry(), "ip1", NOW);
    const second = await createEnquiry(db, enquiry({ name: "Joseph Test" }), "ip1", hours(0.05));
    expect(second.ref).not.toBe(first.ref);
    expect(await db.select().from(mt.mtEnquiries)).toHaveLength(2);
  });

  it("records the hospital chosen on a card, reading its name from our own list", async () => {
    await addHospital("alpha", "Alpha Hospital", "Kolkata");
    await saveProfile(db, profileSchema.parse({ hospitalId: "alpha", ready: true }), "u");
    await createEnquiry(db, enquiry({ hospitalId: "alpha" }), "ip1", NOW);
    expect((await db.select().from(mt.mtEnquiries))[0]).toMatchObject({ hospitalId: "alpha", hospitalName: "Alpha Hospital", hospitalCity: "Kolkata" });
  });

  it("keeps an enquiry whose hospital is not listed, without the hospital", async () => {
    await addHospital("hidden", "Hidden Hospital", "Kolkata");
    await createEnquiry(db, enquiry({ hospitalId: "hidden" }), "ip1", NOW);
    await createEnquiry(db, enquiry({ hospitalId: "no-such-id", phone: "+254712000111" }), "ip1", NOW);
    expect((await db.select().from(mt.mtEnquiries)).map((row) => row.hospitalId)).toEqual([null, null]);
  });

  it("counts the same person asking about another hospital as a new enquiry", async () => {
    for (const id of ["alpha", "beta"]) {
      await addHospital(id, `${id} Hospital`, "Mumbai");
      await saveProfile(db, profileSchema.parse({ hospitalId: id, ready: true }), "u");
    }
    const first = await createEnquiry(db, enquiry({ hospitalId: "alpha" }), "ip1", NOW);
    const again = await createEnquiry(db, enquiry({ hospitalId: "alpha" }), "ip1", hours(0.05));
    const other = await createEnquiry(db, enquiry({ hospitalId: "beta" }), "ip1", hours(0.05));
    expect(again.created).toBe(false);
    expect(again.ref).toBe(first.ref);
    expect(other.created).toBe(true);
  });

  it("flags transplant and fertility as hospital-led", async () => {
    await createEnquiry(db, enquiry({ treatment: "transplant" }), "ip1", NOW);
    expect((await db.select().from(mt.mtEnquiries))[0].restricted).toBe(true);
  });
});

describe("hospitals and prices", () => {
  const profile = (hospitalId: string, over: Record<string, unknown> = {}) =>
    profileSchema.parse({
      hospitalId, ready: true,
      accreditations: [{ type: "NABH", validUntil: "2027-01-31", verifiedOn: "2026-11-01" }, { type: "JCI", validUntil: "2026-01-01", verifiedOn: "2025-01-01" }], ...over,
    });

  it("lists a hospital from the tick alone, without consent or desk contact", async () => {
    await addHospital("a", "Alpha Hospital", "Kolkata");
    await saveProfile(db, profileSchema.parse({ hospitalId: "a", ready: true }), "u");
    const [listed] = await listPublicHospitals(db, NOW);
    expect(listed.name).toBe("Alpha Hospital");
    expect(listed).toMatchObject({ deskPhone: null, deskEmail: null });
  });

  it("shows desk contact only when the admin enters it", async () => {
    await addHospital("a", "Alpha Hospital", "Kolkata");
    await saveProfile(db, profileSchema.parse({ hospitalId: "a", ready: true, deskPhone: "+91 98300 12345", deskEmail: "desk@example.org" }), "u");
    expect((await listPublicHospitals(db, NOW))[0]).toMatchObject({ deskPhone: "+919830012345", deskEmail: "desk@example.org" });
    await saveProfile(db, profileSchema.parse({ hospitalId: "a", ready: true, deskPhone: "", deskEmail: "" }), "u");
    expect((await listPublicHospitals(db, NOW))[0]).toMatchObject({ deskPhone: null, deskEmail: null });
  });

  it("lists a hospital in any city, shows a city once however it is spelled, and refuses test records", async () => {
    await addHospital("pune", "City Care", "pune");
    await addHospital("durgapur", "Mission Hospital", "Durgapur");
    await addHospital("blr1", "Alpha Hospital", "Bengaluru");
    await addHospital("blr2", "Beta Hospital", "Bangalore");
    await addHospital("t", "EasyHeals Test", "Mumbai");
    for (const id of ["pune", "durgapur", "blr1", "blr2"]) await saveProfile(db, profile(id), "u");
    await expect(saveProfile(db, profile("t"), "u")).rejects.toThrow(/Test records/);
    const cities = (await listPublicHospitals(db, NOW)).map((h) => h.city);
    expect([...new Set(cities)].sort()).toEqual(["Bangalore", "Durgapur", "Pune"]);
  });

  it("lists only ready, active hospitals and hides expired accreditation", async () => {
    await addHospital("a", "Alpha Hospital", "Bengaluru");
    await addHospital("b", "Beta Hospital", "New Delhi", 0);
    await saveProfile(db, profile("a"), "u");
    await saveProfile(db, profile("b"), "u");
    const listed = await listPublicHospitals(db, NOW);
    expect(listed.map((h) => [h.name, h.city])).toEqual([["Alpha Hospital", "Bangalore"]]);
    expect(listed[0].accreditations).toEqual([{ type: "NABH", verifiedYear: "2026" }]);

    // the main Hospitals tab sees every saved profile, with whether patients can see it
    const profiles = await listProfiles(db, NOW);
    expect(profiles.map((p) => [p.hospitalId, p.ready, p.shown]).sort()).toEqual([["a", true, true], ["b", true, false]]);
  });

  it("lists network hospitals only, and hides one that leaves the network", async () => {
    await addHospital("in", "Alpha Hospital", "Kolkata");
    await addHospital("out", "Beta Hospital", "Kolkata", 1, false);
    await saveProfile(db, profile("in"), "u");
    await expect(saveProfile(db, profile("out"), "u")).rejects.toThrow(/network hospitals/);
    // unticking stays possible for a hospital outside the network
    await saveProfile(db, profile("out", { ready: false }), "u");
    expect((await listPublicHospitals(db, NOW)).map((h) => h.name)).toEqual(["Alpha Hospital"]);

    await db.run(sql`UPDATE provider_agreements SET status = 'ended' WHERE hospital_id = 'in'`);
    expect(await listPublicHospitals(db, NOW)).toEqual([]);
  });

  it("never allows a range for transplant or fertility and hides expired ranges", async () => {
    const price = { hospitalId: "a", treatmentId: "cardiac", minAmount: 100, maxAmount: 200, inclusions: "Stay", exclusions: "Flights", approvedBy: "Desk", approvedOn: "2026-12-01", validUntil: "2026-12-31" };
    expect(() => priceSchema.parse({ ...price, treatmentId: "transplant" })).toThrow();
    expect(() => priceSchema.parse({ ...price, maxAmount: 50 })).toThrow();
    await addHospital("a", "Alpha Hospital", "Mumbai");
    await saveProfile(db, profile("a"), "u");
    await savePrice(db, priceSchema.parse(price), "u", NOW);
    await savePrice(db, priceSchema.parse({ ...price, maxAmount: 300 }), "u", NOW);
    expect(await listPublicPrices(db, "cardiac", NOW)).toMatchObject([{ minAmount: 100, maxAmount: 300 }]);
    expect(await listPublicPrices(db, "cardiac", new Date("2027-01-02"))).toEqual([]);
  });
});

describe("partners", () => {
  it("publishes only active partners with authorisation and consent dates", async () => {
    const partner = { countryId: "kenya", name: "P", city: "Nairobi", languages: "English", phone: "+254700000000", authorisedOn: "2026-12-01", consentOn: "2026-12-01" };
    expect(() => partnerSchema.parse({ ...partner, consentOn: undefined })).toThrow();
    expect(() => partnerSchema.parse({ ...partner, phone: "" })).toThrow();
    const id = await savePartner(db, partnerSchema.parse(partner), "u");
    expect(await listPublicPartners(db)).toHaveLength(1);
    await savePartner(db, partnerSchema.parse({ ...partner, id, active: false }), "u");
    expect(await listPublicPartners(db)).toHaveLength(0);
  });

  it("captures a partner request with encrypted contact details and never publishes it", async () => {
    const input = partnerRequestSchema.parse({ name: "Rahim", countryId: "bangladesh", city: "Dhaka", languages: "Bengali", phone: "+880 1712 345678", consent: true });
    await createPartnerRequest(db, input, "ip", NOW);
    await createPartnerRequest(db, input, "ip", hours(1));
    const [row] = await db.select().from(mt.mtPartnerRequests);
    expect(JSON.stringify(row)).not.toContain("1712345678");
    expect(await listPartnerRequests(db)).toMatchObject([{ name: "Rahim", phone: "+8801712345678", status: "new" }]);
    expect(await listPublicPartners(db)).toEqual([]);
  });
});
