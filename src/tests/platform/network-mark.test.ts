/** Search results: who counts as network, and network-first ordering. */
import { createClient } from "@libsql/client";
import { getTableColumns, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { doctorHospitalAffiliations, doctors, hospitals, providerAgreements } from "@/db/schema";
import { markNetworkResults, networkFirst } from "@/lib/network-contact";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

const tableName = (table: object) => (table as { [k: symbol]: string })[Object.getOwnPropertySymbols(table).find((s) => s.description === "drizzle:Name")!];

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  await client.execute("CREATE TABLE hospital_network_terms (hospital_id TEXT PRIMARY KEY, domestic INTEGER, international INTEGER)");
  db = drizzle(client);
  for (const table of [hospitals, doctors, providerAgreements, doctorHospitalAffiliations]) {
    await client.execute(`CREATE TABLE ${tableName(table)} (${Object.values(getTableColumns(table)).map((c) => `"${c.name}"`).join(", ")})`);
  }
});

const agree = (hospitalId: string, status: string, tier: string | null) =>
  db.run(sql`INSERT INTO provider_agreements (id, hospital_id, status, tier_code) VALUES (${`a-${hospitalId}`}, ${hospitalId}, ${status}, ${tier})`);

describe("marking network results", () => {
  it("counts accepted agreements with a tier only, and doctors at those hospitals", async () => {
    await agree("h-net", "accepted", "partner");
    await agree("h-draft", "draft", "basic");
    await agree("h-notier", "accepted", null);
    await db.run(sql`INSERT INTO doctors (id, full_name, slug, is_active, verified, review_sum) VALUES ('d1', 'Dr One', 'd1', 1, 0, 0)`);
    await db.run(sql`INSERT INTO doctors (id, full_name, slug, is_active, verified, review_sum) VALUES ('d2', 'Dr Two', 'd2', 1, 0, 0)`);
    await db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES ('f1', 'd1', 'h-net', 'active', 1)`);
    await db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES ('f2', 'd2', 'h-draft', 'active', 1)`);

    const marked = await markNetworkResults(db, [
      { id: "h-draft", type: "hospital" },
      { id: "h-notier", type: "hospital" },
      { id: "h-net", type: "hospital" },
      { id: "d2", type: "doctor" },
      { id: "d1", type: "doctor" },
    ]);
    const byId = Object.fromEntries(marked.map((m) => [m.id, m]));
    expect(byId["h-net"]).toMatchObject({ inNetwork: true, networkTierCode: "partner" });
    expect(byId["h-draft"]).toMatchObject({ inNetwork: false, networkTierCode: null });
    expect(byId["h-notier"].inNetwork).toBe(false);
    expect(byId["d1"].inNetwork).toBe(true);
    expect(byId["d2"].inNetwork).toBe(false);

    expect(networkFirst(marked).map((m) => m.id).slice(0, 2).sort()).toEqual(["d1", "h-net"]);
  });

  it("keeps the order inside each group", () => {
    const out = networkFirst([{ id: "a" }, { id: "b", inNetwork: true }, { id: "c" }, { id: "d", inNetwork: true }]);
    expect(out.map((o) => o.id)).toEqual(["b", "d", "a", "c"]);
  });
});
