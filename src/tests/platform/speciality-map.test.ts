/** Approving which speciality each treatment belongs to (register F1–F3), on a scratch database. */
import { createClient } from "@libsql/client";
import { getTableColumns, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { taxonomyEdges, taxonomyNodes } from "@/db/schema";
import { loadSpecialityMap, saveSpecialityMap } from "@/lib/speciality-map";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  for (const table of [taxonomyNodes, taxonomyEdges]) {
    const columns = Object.values(getTableColumns(table)).map((c) => `"${c.name}"`);
    await client.execute(`CREATE TABLE ${getTableName(table)} (${columns.join(", ")})`);
  }
  const node = (id: string, type: string, title: string, active = 1) =>
    db.run(sql`INSERT INTO taxonomy_nodes (id, type, slug, title, is_active) VALUES (${id}, ${type}, ${id}, ${title}, ${active})`);
  await node("s-heart", "specialty", "Cardiology");
  await node("s-bone", "specialty", "Orthopaedics");
  await node("t-knee", "treatment", "Knee Replacement");
  await node("t-bypass", "treatment", "Bypass Surgery");
  await node("p-ecg", "procedure", "ECG");
  await node("t-old", "treatment", "Retired", 0);
});

const proposal = [
  { slug: "t-knee", speciality: "Orthopaedics" },
  { slug: "t-bypass", speciality: "Cardiology" },
  { slug: "p-ecg", speciality: null },
  { slug: "t-unknown-title", speciality: "Nonexistent Speciality" },
];

describe("the approval screen's data", () => {
  it("lists specialities and active items, with the proposal matched by slug", async () => {
    const map = await loadSpecialityMap(db, proposal);
    expect(map.specialties.map((s) => s.title)).toEqual(["Cardiology", "Orthopaedics"]);
    expect(map.items.map((i) => i.slug).sort()).toEqual(["p-ecg", "t-bypass", "t-knee"]); // not the retired one, not the specialities
    const byId = Object.fromEntries(map.items.map((i) => [i.id, i]));
    expect(byId["t-knee"]).toMatchObject({ draftId: "s-bone", currentId: null });
    expect(byId["t-bypass"]).toMatchObject({ draftId: "s-heart", currentId: null });
    expect(byId["p-ecg"].draftId).toBeNull();
  });
});

describe("saving", () => {
  it("stores one speciality per item and shows it as approved", async () => {
    await saveSpecialityMap(db, [{ id: "t-knee", specialityId: "s-bone" }, { id: "t-bypass", specialityId: "s-heart" }]);
    const map = await loadSpecialityMap(db, proposal);
    const byId = Object.fromEntries(map.items.map((i) => [i.id, i]));
    expect(byId["t-knee"].currentId).toBe("s-bone");
    expect(byId["t-bypass"].currentId).toBe("s-heart");
    expect(byId["p-ecg"].currentId).toBeNull();
  });

  it("changing an item's speciality replaces the old one, never adds a second", async () => {
    await saveSpecialityMap(db, [{ id: "t-knee", specialityId: "s-bone" }]);
    await saveSpecialityMap(db, [{ id: "t-knee", specialityId: "s-heart" }]);
    const rows = await db.select().from(taxonomyEdges);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ parentNodeId: "s-heart", childNodeId: "t-knee" });
  });

  it("a null speciality removes it", async () => {
    await saveSpecialityMap(db, [{ id: "t-knee", specialityId: "s-bone" }]);
    await saveSpecialityMap(db, [{ id: "t-knee", specialityId: null }]);
    expect(await db.select().from(taxonomyEdges)).toHaveLength(0);
  });

  it("the last choice for the same item wins", async () => {
    await saveSpecialityMap(db, [{ id: "t-knee", specialityId: "s-bone" }, { id: "t-knee", specialityId: "s-heart" }]);
    expect((await db.select().from(taxonomyEdges))[0].parentNodeId).toBe("s-heart");
  });

  it("refuses unknown items and non-specialities, and saves nothing", async () => {
    await expect(saveSpecialityMap(db, [{ id: "t-knee", specialityId: "s-bone" }, { id: "nope", specialityId: "s-heart" }])).rejects.toThrow();
    await expect(saveSpecialityMap(db, [{ id: "t-knee", specialityId: "t-bypass" }])).rejects.toThrow();
    await expect(saveSpecialityMap(db, [{ id: "s-heart", specialityId: "s-bone" }])).rejects.toThrow();
    expect(await db.select().from(taxonomyEdges)).toHaveLength(0);
  });

  it("does nothing when given nothing", async () => {
    expect(await saveSpecialityMap(db, [])).toEqual({ saved: 0 });
  });
});
