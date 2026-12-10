/** One contact rule for network hospitals (register C1–C6), run on a scratch database. */
import { createClient } from "@libsql/client";
import { getTableColumns, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { doctorHospitalAffiliations, hospitals, providerAgreements } from "@/db/schema";
import {
  applyNetworkContactToResults,
  applyNetworkDeskContact,
  doctorContact,
  EASYHEALS_CONTACT,
  hospitalContact,
  networkDoctorIds,
  networkHospitalIds,
} from "@/lib/network-contact";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  await client.execute("CREATE TABLE hospital_network_terms (hospital_id TEXT PRIMARY KEY, domestic INTEGER, international INTEGER)");
  db = drizzle(client);
  for (const table of [hospitals, providerAgreements, doctorHospitalAffiliations]) {
    const name = (table as unknown as { [k: symbol]: string })[Object.getOwnPropertySymbols(table).find((s) => s.description === "drizzle:Name")!];
    const columns = Object.values(getTableColumns(table)).map((c) => `"${c.name}"`);
    await client.execute(`CREATE TABLE ${name} (${columns.join(", ")})`);
  }
  // hospital h-net has an accepted agreement with a tier; h-draft only a draft; h-plain none
  await db.run(sql`INSERT INTO provider_agreements (id, hospital_id, status, tier_code) VALUES ('a1', 'h-net', 'accepted', 'basic')`);
  await db.run(sql`INSERT INTO provider_agreements (id, hospital_id, status, tier_code) VALUES ('a2', 'h-draft', 'draft', 'basic')`);
  await db.run(sql`INSERT INTO provider_agreements (id, hospital_id, status, tier_code) VALUES ('a3', 'h-notier', 'accepted', NULL)`);
  // d-net works at the network hospital; d-plain at a normal one; d-past used to work at the network one
  await db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES ('f1', 'd-net', 'h-net', 'active', 1)`);
  await db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES ('f2', 'd-plain', 'h-plain', 'active', 1)`);
  await db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES ('f3', 'd-past', 'h-net', 'removed', 0)`);
});

describe("the EasyHeals contact", () => {
  it("is the team number and marketing@easyheals.com", () => {
    expect(EASYHEALS_CONTACT.phone).toBe("+919175576299");
    expect(EASYHEALS_CONTACT.phoneDisplay).toBe("+91 91755 76299");
    expect(EASYHEALS_CONTACT.email).toBe("marketing@easyheals.com");
  });
});

describe("hospitals", () => {
  const own = { name: "Apollo", phone: "+91 20 1111 2222", email: "desk@apollo.test", phones: ["+91 20 3333"], emailIds: ["billing@apollo.test"], contactPerson: "Mr Rao", contactPhone: "+91 98765", contactEmail: "rao@apollo.test", website: "https://apollo.test" };

  it("a network hospital shows EasyHeals and none of its own phones, emails or contact people", () => {
    const shown = hospitalContact(own, true);
    expect(shown.phone).toBe(EASYHEALS_CONTACT.phone);
    expect(shown.email).toBe(EASYHEALS_CONTACT.email);
    expect(shown.phones).toEqual([]);
    expect(shown.emailIds).toEqual([]);
    expect(shown.contactPerson).toBeNull();
    expect(shown.contactPhone).toBeNull();
    expect(shown.contactEmail).toBeNull();
    const everything = JSON.stringify(shown);
    for (const secret of ["1111 2222", "desk@apollo", "3333", "billing@apollo", "Rao", "98765", "rao@apollo"]) expect(everything).not.toContain(secret);
    expect(shown.website).toBe("https://apollo.test");
  });

  it("any other hospital keeps its own contact", () => {
    expect(hospitalContact(own, false)).toBe(own);
  });

  it("finds network hospitals: accepted agreement with a tier only", async () => {
    const set = await networkHospitalIds(db, ["h-net", "h-draft", "h-notier", "h-plain", ""]);
    expect([...set]).toEqual(["h-net"]);
  });
});

describe("doctors", () => {
  it("a doctor at a network hospital shows no phone or email", () => {
    const shown = doctorContact({ phone: "+91 98", email: "dr@x.test", contactPhone: "1", contactEmail: "2", fullName: "Dr A" }, true);
    expect(shown).toMatchObject({ phone: null, email: null, contactPhone: null, contactEmail: null, fullName: "Dr A" });
  });

  it("finds doctors with an active affiliation at a network hospital", async () => {
    const set = await networkDoctorIds(db, ["d-net", "d-plain", "d-past"]);
    expect([...set]).toEqual(["d-net"]);
  });
});

describe("search results", () => {
  it("replaces network hospitals' phones and removes network doctors' phones", async () => {
    const results = await applyNetworkContactToResults(db, [
      { id: "h-net", type: "hospital", phone: "own-1" },
      { id: "h-plain", type: "hospital", phone: "own-2" },
      { id: "d-net", type: "doctor", phone: "own-3" },
      { id: "d-plain", type: "doctor", phone: "own-4" },
    ]);
    expect(results.map((r) => r.phone)).toEqual([EASYHEALS_CONTACT.phone, "own-2", null, "own-4"]);
  });

  it("returns the list untouched when nothing is in the network", async () => {
    const items = [{ id: "h-plain", type: "hospital", phone: "own-2" }];
    expect(await applyNetworkContactToResults(db, items)).toBe(items);
  });
});

describe("medical tourism cards", () => {
  it("network hospitals show the EasyHeals desk instead of their own", async () => {
    const cards = await applyNetworkDeskContact(db, [
      { id: "h-net", deskPhone: "+91 own", deskEmail: "own@x.test" },
      { id: "h-plain", deskPhone: null, deskEmail: null },
    ]);
    expect(cards[0]).toMatchObject({ deskPhone: EASYHEALS_CONTACT.phone, deskEmail: EASYHEALS_CONTACT.email });
    expect(cards[1]).toMatchObject({ deskPhone: null, deskEmail: null });
  });
});
