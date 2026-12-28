/** Network match (plan item 8): who is shown, in what order, and what a card may carry. */
import { createClient } from "@libsql/client";
import { getTableColumns, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { doctorHospitalAffiliations, doctors, hospitals, providerAgreements, taxonomyEdges, taxonomyNodes } from "@/db/schema";
import {
  buildSpecialityIndex,
  compareCandidates,
  distanceKm,
  isNearEnough,
  networkDoctorMatches,
  networkHospitalMatches,
  networkHospitalsForTreatment,
  normalise,
  resolveSpecialities,
} from "@/lib/network-match";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

const tableName = (table: object) => (table as { [k: symbol]: string })[Object.getOwnPropertySymbols(table).find((s) => s.description === "drizzle:Name")!];

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  await client.execute("CREATE TABLE hospital_network_terms (hospital_id TEXT PRIMARY KEY, domestic INTEGER, international INTEGER)");
  db = drizzle(client);
  for (const table of [hospitals, doctors, providerAgreements, doctorHospitalAffiliations, taxonomyNodes, taxonomyEdges]) {
    await client.execute(`CREATE TABLE ${tableName(table)} (${Object.values(getTableColumns(table)).map((c) => `"${c.name}"`).join(", ")})`);
  }
  // approved speciality map: Cardiology and Orthopaedics, with a treatment under each
  for (const [id, type, title] of [["s-card", "specialty", "Cardiology"], ["s-orth", "specialty", "Orthopaedics"], ["s-ent", "specialty", "ENT"], ["t-ang", "treatment", "Angioplasty & Stent"], ["t-knee", "treatment", "Knee Replacement"]]) {
    await db.run(sql`INSERT INTO taxonomy_nodes (id, type, slug, title, is_active) VALUES (${id}, ${type}, ${id}, ${title}, 1)`);
  }
  await db.run(sql`INSERT INTO taxonomy_edges (id, parent_node_id, child_node_id) VALUES ('e1', 's-card', 't-ang')`);
  await db.run(sql`INSERT INTO taxonomy_edges (id, parent_node_id, child_node_id) VALUES ('e2', 's-orth', 't-knee')`);
});

const hospital = (id: string, city: string, specialties: string[], over: { active?: number; rating?: number; reviews?: number; lat?: number; lng?: number } = {}) =>
  db.run(sql`INSERT INTO hospitals (id, name, slug, city, specialties, is_active, is_private, rating, review_count, latitude, longitude)
    VALUES (${id}, ${`Hospital ${id}`}, ${id}, ${city}, ${JSON.stringify(specialties)}, ${over.active ?? 1}, 1, ${over.rating ?? 0}, ${over.reviews ?? 0}, ${over.lat ?? null}, ${over.lng ?? null})`);
const agree = (hospitalId: string, status = "accepted", tier: string | null = "basic") =>
  db.run(sql`INSERT INTO provider_agreements (id, hospital_id, status, tier_code) VALUES (${`a-${hospitalId}-${status}`}, ${hospitalId}, ${status}, ${tier})`);
const doctor = (id: string, specialization: string, atHospital: string, over: { years?: number; rating?: number; reviews?: number; languages?: string[] } = {}) =>
  Promise.all([
    db.run(sql`INSERT INTO doctors (id, full_name, slug, specialization, languages, years_of_experience, rating, review_count, is_active, verified, review_sum)
      VALUES (${id}, ${`Dr ${id}`}, ${id}, ${specialization}, ${JSON.stringify(over.languages ?? [])}, ${over.years ?? null}, ${over.rating ?? 0}, ${over.reviews ?? 0}, 1, 0, 0)`),
    db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES (${`f-${id}`}, ${id}, ${atHospital}, 'active', 1)`),
  ]);

describe("reading free text as a speciality", () => {
  const index = buildSpecialityIndex(
    [{ id: "s1", type: "specialty", title: "Cardiology" }, { id: "s2", type: "specialty", title: "ENT" }, { id: "s3", type: "specialty", title: "Oncology" }, { id: "t1", type: "treatment", title: "Angioplasty & Stent" }],
    [{ parent: "s1", child: "t1" }],
  );

  it("takes exact names, treatments from the approved map, department aliases, and names inside a title", () => {
    expect(normalise("Cardiac   Sciences!")).toBe("cardiac sciences");
    expect([...resolveSpecialities(["Cardiology"], index)]).toEqual(["s1"]);
    expect([...resolveSpecialities(["Angioplasty & Stent"], index)]).toEqual(["s1"]);
    expect([...resolveSpecialities(["Cardiac Sciences"], index)]).toEqual(["s1"]);
    expect([...resolveSpecialities(["ENT Specialist"], index)]).toEqual(["s2"]);
    expect([...resolveSpecialities(["Head & Neck Surgical Oncology"], index)]).toEqual(["s3"]);
  });

  it("does not match a speciality inside another word", () => {
    expect(resolveSpecialities(["Dentist", "Student health"], index).size).toBe(0);
    expect(resolveSpecialities([null, "", "  "], index).size).toBe(0);
  });
});

describe("ranking", () => {
  const base = { sameCity: false, km: null, fit: 1, years: 0, rating: null, tier: "basic" };
  it("puts the same city first, then the nearer, then the better fit, experience, rating and tier", () => {
    expect(compareCandidates({ ...base, sameCity: true }, base)).toBeLessThan(0);
    expect(compareCandidates({ ...base, km: 10 }, { ...base, km: 40 })).toBeLessThan(0);
    expect(compareCandidates({ ...base, fit: 3 }, { ...base, fit: 1 })).toBeLessThan(0);
    expect(compareCandidates({ ...base, years: 20 }, { ...base, years: 5 })).toBeLessThan(0);
    expect(compareCandidates({ ...base, rating: 4.8 }, { ...base, rating: 4.1 })).toBeLessThan(0);
    expect(compareCandidates({ ...base, tier: "premium" }, { ...base, tier: "basic" })).toBeLessThan(0);
  });
  it("counts the same state as near when there are no coordinates, and prefers the closest experience", () => {
    expect(compareCandidates({ ...base, sameState: true }, base)).toBeLessThan(0);
    expect(compareCandidates({ ...base, sameState: true }, { ...base, km: 900 })).toBeLessThan(0);
    expect(compareCandidates({ ...base, km: 40 }, { ...base, sameState: true })).toBeLessThan(0);
    expect(compareCandidates({ ...base, yearsGap: 2, years: 12 }, { ...base, yearsGap: 9, years: 25 })).toBeLessThan(0);
  });
  it("treats the same city, up to 300 km, or the same state without coordinates as near", () => {
    const card = (reason: object, km: number | null, sameState = false) => ({ reason, km, sameState }) as never;
    expect(isNearEnough(card({ kind: "speciality-city" }, null))).toBe(true);
    expect(isNearEnough(card({ kind: "speciality-near" }, 250))).toBe(true);
    expect(isNearEnough(card({ kind: "speciality-near" }, 420))).toBe(false);
    expect(isNearEnough(card({ kind: "speciality" }, null, true))).toBe(true);
    expect(isNearEnough(card({ kind: "speciality" }, null, false))).toBe(false);
  });
  it("measures distance, and says nothing when a place has no coordinates", () => {
    expect(distanceKm({ lat: 18.52, lng: 73.86 }, { lat: 19.07, lng: 72.88 })).toBeGreaterThan(100); // Pune to Mumbai
    expect(distanceKm({ lat: 18.52, lng: 73.86 }, { lat: null, lng: null })).toBeNull();
  });
});

describe("network hospitals for a hospital page", () => {
  it("shows network hospitals with the same speciality only, the viewer's city first", async () => {
    await hospital("viewer", "Pune", ["Cardiology"]);
    await hospital("pune-net", "Pune", ["Cardiology", "Orthopaedics"]);
    await hospital("kol-net", "Kolkata", ["Cardiology"]);
    await hospital("pune-other-spec", "Pune", ["Orthopaedics"]);
    await hospital("pune-plain", "Pune", ["Cardiology"]); // not in the network
    await hospital("pune-draft", "Pune", ["Cardiology"]);
    for (const id of ["pune-net", "kol-net", "pune-other-spec"]) await agree(id);
    await agree("pune-draft", "draft");

    const matches = await networkHospitalMatches(db, { hospitalId: "viewer", city: "Pune", departments: ["Cardiology"] });
    expect(matches.map((card) => card.id)).toEqual(["pune-net", "kol-net"]);
    expect(matches[0].reason).toMatchObject({ kind: "speciality-city", speciality: "Cardiology", city: "Pune" });
    expect(matches[1].reason.kind).toBe("speciality");
  });

  it("never shows the hospital itself, a closed hospital, or any phone or email", async () => {
    await hospital("self", "Pune", ["Cardiology"]);
    await agree("self");
    await hospital("closed", "Pune", ["Cardiology"], { active: 0 });
    await agree("closed");
    await hospital("open", "Pune", ["Cardiology"]);
    await agree("open");
    const matches = await networkHospitalMatches(db, { hospitalId: "self", city: "Pune", departments: ["Cardiology"] });
    expect(matches.map((card) => card.id)).toEqual(["open"]);
    expect(Object.keys(matches[0]).some((key) => /phone|email/i.test(key))).toBe(false);
  });

  it("treats Bangalore and Bengaluru as one city, and ranks by distance outside it", async () => {
    await hospital("viewer", "Bangalore", ["Cardiology"], { lat: 12.97, lng: 77.59 });
    await hospital("blr", "Bengaluru", ["Cardiology"]);
    await hospital("chennai", "Chennai", ["Cardiology"], { lat: 13.08, lng: 80.27 });
    await hospital("kolkata", "Kolkata", ["Cardiology"], { lat: 22.57, lng: 88.36 });
    for (const id of ["blr", "chennai", "kolkata"]) await agree(id);
    const matches = await networkHospitalMatches(db, { hospitalId: "viewer", city: "Bangalore", latitude: 12.97, longitude: 77.59, departments: ["Cardiology"] });
    expect(matches.map((card) => card.id)).toEqual(["blr", "chennai", "kolkata"]);
    expect(matches[1].reason.kind).toBe("speciality-near");
  });

  it("shows two or three main procedures, counts a rating only with enough reviews, and shows nothing when the page has no speciality", async () => {
    await hospital("viewer", "Pune", ["Cardiology"]);
    await hospital("net", "Pune", ["Cardiology", "Angioplasty & Stent", "Knee Replacement", "Unmapped thing"], { rating: 4.9, reviews: 2 });
    await agree("net");
    const [card] = await networkHospitalMatches(db, { hospitalId: "viewer", city: "Pune", departments: ["Cardiology"] });
    expect(card.procedures).toEqual(["Angioplasty & Stent", "Knee Replacement"]);
    expect(card.rating).toBeNull();
    expect(card.reviewCount).toBe(2);
    expect(await networkHospitalMatches(db, { city: "Pune", departments: ["Nothing known"] })).toEqual([]);
  });
});

describe("network doctors for a doctor page", () => {
  it("shows network doctors of the same speciality, same city first, then the more experienced", async () => {
    await hospital("pune-net", "Pune", []);
    await hospital("kol-net", "Kolkata", []);
    await hospital("plain", "Pune", []);
    await agree("pune-net");
    await agree("kol-net");
    await doctor("young", "Cardiologist, Cardiology", "pune-net", { years: 4 });
    await doctor("senior", "Cardiology", "pune-net", { years: 25, languages: ["English", "Hindi", "Marathi", "Tamil"] });
    await doctor("far", "Cardiology", "kol-net", { years: 40 });
    await doctor("other", "Orthopaedics", "pune-net", { years: 30 });
    await doctor("not-network", "Cardiology", "plain", { years: 50 });
    await doctor("self", "Cardiology", "pune-net");

    const matches = await networkDoctorMatches(db, { doctorId: "self", city: "Pune", specialization: "Cardiology" });
    expect(matches.map((card) => card.id)).toEqual(["senior", "young", "far"]);
    expect(matches[0]).toMatchObject({ kind: "doctor", hospitalName: "Hospital pune-net", url: "/doctors/senior", languages: ["English", "Hindi", "Marathi"] });
    expect(Object.keys(matches[0]).some((key) => /phone|email/i.test(key))).toBe(false);
  });

  it("lists a doctor once even with two network affiliations", async () => {
    await hospital("a", "Pune", []);
    await hospital("b", "Pune", []);
    await agree("a", "accepted", "basic");
    await agree("b", "accepted", "premium");
    await doctor("dr", "Cardiology", "a");
    await db.run(sql`INSERT INTO doctor_hospital_affiliations (id, doctor_id, hospital_id, affiliation_status, is_active) VALUES ('f-extra', 'dr', 'b', 'active', 1)`);
    const matches = await networkDoctorMatches(db, { city: "Pune", specialization: "Cardiology" });
    expect(matches).toHaveLength(1);
    expect(matches[0].tier).toBe("premium");
  });
});

describe("network hospitals for a treatment page", () => {
  it("says a hospital offers the treatment only when it lists it, and ranks those first", async () => {
    await hospital("lists-it", "Kolkata", ["Cardiology", "Angioplasty & Stent"]);
    await hospital("heart", "Pune", ["Cardiology"]);
    await hospital("bones", "Pune", ["Orthopaedics"]);
    await hospital("plain", "Pune", ["Cardiology", "Angioplasty & Stent"]);
    for (const id of ["lists-it", "heart", "bones"]) await agree(id);
    const matches = await networkHospitalsForTreatment(db, { treatmentId: "t-ang", treatmentTitle: "Angioplasty & Stent" });
    expect(matches.map((card) => card.id)).toEqual(["lists-it", "heart"]);
    expect(matches[0].reason).toEqual({ kind: "treatment", treatment: "Angioplasty & Stent", city: "Kolkata" });
    // only has the speciality: never "offers the treatment"
    expect(matches[1].reason).toEqual({ kind: "speciality", speciality: "Cardiology", city: "Pune" });
    expect(await networkHospitalsForTreatment(db, { treatmentId: "x", treatmentTitle: "Not in the map" })).toEqual([]);
  });
});

describe("matching follows what the hospital is mostly about", () => {
  it("puts a cancer hospital's cancer matches above a general hospital with more departments in common", async () => {
    for (const [id, title] of [["s-onc", "Oncology"], ["s-anae", "Anaesthesiology"], ["s-gs", "General Surgery"]]) {
      await db.run(sql`INSERT INTO taxonomy_nodes (id, type, slug, title, is_active) VALUES (${id}, 'specialty', ${id}, ${title}, 1)`);
    }
    await hospital("general", "Delhi", ["Anaesthesiology", "General Surgery", "ENT"]);
    await hospital("cancer", "Chennai", ["Oncology"]);
    await agree("general");
    await agree("cancer");
    vi.setSystemTime(Date.now() + 11 * 60_000); // the speciality list is held for ten minutes
    const matches = await networkHospitalMatches(db, { city: "Mumbai", departments: ["Medical Oncology", "Surgical Oncology", "Anaesthesiology", "General Surgery", "ENT"] });
    vi.useRealTimers();
    expect(matches.map((m) => m.id)).toEqual(["cancer", "general"]);
    expect(matches[0].reason).toMatchObject({ speciality: "Oncology" });
  });
});
