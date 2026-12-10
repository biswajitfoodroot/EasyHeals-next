/** Hospital onboarding (plan items 36-43), on a scratch database built from the real patch file. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { eq, getTableColumns, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hospitalCrmSync } from "@/db/onboarding-schema";
import { agreementEvents, appointments, doctorHospitalAffiliations, entityAccessRequests, hospitalAccounts, hospitals, leads, providerAgreements, roles, searchLogs, userRoleMap, users } from "@/db/schema";
import { networkHospitalIds } from "@/lib/network-contact";
import { OnboardingError, decideRegistration, saveSignedDocument, saveTerms, sendAgreement, signingBlockers, updateOutreach, type TermsInput } from "@/lib/onboarding/actions";
import { confirmMatch, rejectMatch, runCrmCheck, sendHospitalToCrm, suggestMatches } from "@/lib/onboarding/crm-sync";
import { filterRows, loadHospitalRecord, loadOnboardingRows, queueOrder, sortRows } from "@/lib/onboarding/data";
import { funnel, missingForSigning, stageOf } from "@/lib/onboarding/rules";
import { CrmError, type CrmClient, type CrmHospitalRecord } from "@/lib/medical-tourism/server/crm-client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;
const NOW = new Date("2026-12-10T10:00:00Z");

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  // plain tables with the app's column names; constraints are not what is tested here
  for (const table of [hospitals, providerAgreements, agreementEvents, users, roles, userRoleMap, appointments, leads, searchLogs, doctorHospitalAffiliations, hospitalAccounts, entityAccessRequests]) {
    const columns = Object.values(getTableColumns(table)).map((c) => `"${c.name}"${c.name === "id" ? " TEXT PRIMARY KEY" : ""}`);
    await client.execute(`CREATE TABLE ${getTableName(table)} (${columns.join(", ")})`);
  }
  const patch = readFileSync(join(process.cwd(), "drizzle/patches/0004_hospital_onboarding.sql"), "utf8");
  for (const statement of patch.split("--> statement-breakpoint")) await client.execute(statement);
  await addHospital("h1", "Crest Hospital", "Pune");
  await addHospital("h2", "Vijaya Hospital", "Kolkata");
});

const addHospital = (id: string, name: string, city: string) =>
  db.run(sql`INSERT INTO hospitals (id, name, slug, city, source, is_active, rating, review_count) VALUES (${id}, ${name}, ${id}, ${city}, 'ai_research', 1, 0, 0)`);
const accept = (hospitalId: string) =>
  db.run(sql`INSERT INTO provider_agreements (id, hospital_id, status, tier_code) VALUES (${`a-${hospitalId}`}, ${hospitalId}, 'accepted', 'basic')`);

const TERMS: TermsInput = {
  domestic: true, international: true, domesticPercent: 10, internationalPercent: 10,
  services: "Cardiology", deskContact: "Admissions desk", answerHours: "9 to 6", patientPromises: null,
  validFrom: "2026-12-01", validUntil: null,
};
const complete = async (hospitalId: string, terms: Partial<TermsInput> = {}) => {
  await saveTerms(db, hospitalId, { ...TERMS, ...terms }, "u1", NOW);
  await saveSignedDocument(db, hospitalId, { url: "private://doc", name: "signed.pdf", type: "application/pdf" }, "u1", NOW);
};

describe("domestic and international scope (item 43)", () => {
  it("keeps a signed hospital in both lists until a scope is unticked", async () => {
    await accept("h1");
    expect(await networkHospitalIds(db, ["h1"])).toEqual(new Set(["h1"]));
    expect(await networkHospitalIds(db, ["h1"], "international")).toEqual(new Set(["h1"]));
  });

  it("drops it only from the list that was unticked", async () => {
    await accept("h1");
    await saveTerms(db, "h1", { ...TERMS, domestic: false }, "u1", NOW);
    expect(await networkHospitalIds(db, ["h1"])).toEqual(new Set());
    expect(await networkHospitalIds(db, ["h1"], "international")).toEqual(new Set(["h1"]));
  });
});

describe("signing is blocked until the checklist and document are complete (item 39)", () => {
  it("lists what is missing", async () => {
    expect(await signingBlockers(db, "h1")).toEqual(["the agreed terms", "the signed document"]);
    await saveTerms(db, "h1", { ...TERMS, internationalPercent: null }, "u1", NOW);
    expect(await signingBlockers(db, "h1")).toEqual(["the percentage for international patients", "the signed document"]);
  });

  it("does not ask for a percentage for a scope that is not agreed", () => {
    expect(missingForSigning({ ...TERMS, international: false, internationalPercent: null, documentUrl: "x" })).toEqual([]);
  });

  it("refuses to send an incomplete agreement, and publishes a complete one without making it network", async () => {
    await expect(sendAgreement(db, "h1", "partner", "u1", NOW)).rejects.toThrow(OnboardingError);
    await complete("h1");
    await sendAgreement(db, "h1", "partner", "u1", NOW);
    expect((await loadHospitalRecord(db, "h1"))!.stage).toBe("agreement_sent");
    expect(await networkHospitalIds(db, ["h1"])).toEqual(new Set()); // the hospital has not accepted yet
  });

  it("never hands the document's storage address to the screen", async () => {
    await complete("h1");
    const record = (await loadHospitalRecord(db, "h1"))!;
    expect(record.terms).toMatchObject({ hasDocument: true, documentName: "signed.pdf" });
    expect(record.terms).not.toHaveProperty("documentUrl");
  });
});

describe("outreach (item 37)", () => {
  it("a call moves a listed hospital to contacted and logs it", async () => {
    await updateOutreach(db, "h1", { activity: { kind: "call", note: "Spoke to the manager" } }, "u1", NOW);
    const record = (await loadHospitalRecord(db, "h1"))!;
    expect(record.stage).toBe("contacted");
    expect(record.outreach!.lastContactAt).toEqual(NOW);
    expect(record.activities).toHaveLength(1);
  });

  it("needs a reason and a date to mark declined", async () => {
    await expect(updateOutreach(db, "h1", { stage: "declined" }, "u1", NOW)).rejects.toThrow("why");
    await expect(updateOutreach(db, "h1", { stage: "declined", declinedReason: "Not now" }, "u1", NOW)).rejects.toThrow("date");
  });

  it("takes signed from the agreement, never from the advisor", () => {
    expect(stageOf("signed", "declined")).toBe("signed");
    expect(stageOf("none", "signed")).toBe("listed");
    expect(stageOf("ended", null)).toBe("ended");
    expect(stageOf("ended", "in_discussion")).toBe("in_discussion");
  });
});

describe("the list, the queue and the funnel (items 36, 38, 42)", () => {
  it("shows the columns and filters them", async () => {
    await accept("h2");
    const rows = await loadOnboardingRows(db, NOW);
    expect(rows.find((r) => r.id === "h1")).toMatchObject({ origin: "AI research", stage: "listed", agreement: "none", inCrm: false });
    expect(filterRows(rows, { stage: "signed" }).map((r) => r.id)).toEqual(["h2"]);
    expect(filterRows(rows, { q: "pune" }).map((r) => r.id)).toEqual(["h1"]);
  });

  it("shows when a hospital was last asked for, and filters and sorts by it", async () => {
    await addHospital("h3", "Never Asked", "Pune");
    const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
    await db.insert(appointments).values([{ id: "p1", hospitalId: "h1", createdAt: ago(40) }]);
    await db.insert(appointments).values([{ id: "p2", hospitalId: "h2", createdAt: ago(50) }]);
    await db.insert(leads).values([{ id: "l1", hospitalId: "h2", createdAt: ago(2) }]);
    const rows = await loadOnboardingRows(db, NOW);
    expect(rows.find((r) => r.id === "h2")).toMatchObject({ requests: 2, lastRequestAt: ago(2).toISOString() });
    expect(filterRows(rows, { requestedDays: 7 }, NOW).map((r) => r.id)).toEqual(["h2"]);
    expect(sortRows(rows, "latest").map((r) => r.id)).toEqual(["h2", "h1", "h3"]);
    expect(sortRows(rows, "oldest").map((r) => r.id)).toEqual(["h1", "h2", "h3"]);
  });

  it("puts an overdue follow-up ahead of a hospital patients asked for, and leaves signed ones out", async () => {
    await addHospital("h3", "Signed Hospital", "Pune");
    await accept("h3");
    await db.run(sql`INSERT INTO appointments (id, hospital_id, created_at) VALUES ('p1', 'h2', ${NOW.getTime()})`);
    await updateOutreach(db, "h1", { nextFollowUpAt: new Date("2026-12-01") }, "u1", NOW);
    const rows = await loadOnboardingRows(db, NOW);
    expect(filterRows(rows, { followUp: true }).map((r) => r.id)).toEqual(["h1"]);
    expect(queueOrder(rows, NOW).map((r) => r.id)).toEqual(["h1", "h2"]);
  });

  it("counts hospitals per stage", () => {
    expect(funnel([{ stage: "listed" as const, city: "Pune" }, { stage: "signed" as const, city: "Pune" }], (r) => r.city)[0])
      .toMatchObject({ key: "Pune", total: 2, listed: 1, signed: 1 });
  });
});

describe("a hospital's own sign-up", () => {
  const register = () => db.run(sql`INSERT INTO hospitals (id, name, slug, city, source, is_active, reg_status, rating, review_count) VALUES ('s1', 'New Care', 's1', 'Pune', 'self_reg', 0, 'pending', 0, 0)`);

  it("is listed for staff, first, with the contact, but is not sent to the CRM", async () => {
    await register();
    await db.insert(hospitalAccounts).values({ id: "acc1", hospitalId: "s1", email: "owner@newcare.test", phone: "9000000002", contactName: "Ravi", designation: "Director" });
    const rows = await loadOnboardingRows(db, NOW);
    expect(sortRows(rows)[0]).toMatchObject({ id: "s1", awaitingApproval: true });
    expect(filterRows(rows, { awaitingApproval: true }).map((r) => r.id)).toEqual(["s1"]);
    expect((await loadHospitalRecord(db, "s1"))!.contacts).toEqual([{ name: "Ravi", designation: "Director", phone: "9000000002", email: "owner@newcare.test", from: "Registration" }]);
    await expect(sendHospitalToCrm(db, fakeCrm([]).client, "s1", "u1", NOW)).rejects.toThrow("Approve");
  });

  it("becomes visible only when approved, and can be decided once", async () => {
    await register();
    await decideRegistration(db, "s1", "approve", NOW);
    expect((await loadHospitalRecord(db, "s1"))!).toMatchObject({ awaitingApproval: false, hospital: { isActive: true, regStatus: "active" } });
    await expect(decideRegistration(db, "s1", "reject", NOW)).rejects.toThrow("not waiting");
  });

  it("disappears from the list when rejected", async () => {
    await register();
    await decideRegistration(db, "s1", "reject", NOW);
    expect((await loadOnboardingRows(db, NOW)).map((r) => r.id)).not.toContain("s1");
  });

  it("cannot approve a hospital that staff switched off", async () => {
    await db.run(sql`UPDATE hospitals SET is_active = 0 WHERE id = 'h1'`);
    await expect(decideRegistration(db, "h1", "approve", NOW)).rejects.toThrow("not waiting");
  });
});

const record = (id: string, name: string, city: string | null): CrmHospitalRecord => ({ id, name, city, contactPerson: "Desk", contactPhone: "123", contactEmail: null });

function fakeCrm(records: CrmHospitalRecord[], payouts = 0) {
  const crm = {
    allHospitals: vi.fn(async () => records),
    createHospital: vi.fn(async () => ({ id: "new-1" })),
    payoutCount: vi.fn(async () => payouts),
    createPayout: vi.fn(async () => undefined),
  };
  return { crm, client: crm as unknown as CrmClient };
}

describe("CRM matching and sending (items 40, 41)", () => {
  it("suggests the same name in the same city, never one in another city or one already rejected", () => {
    const records = [record("c1", "Crest Hospitals", "Pune"), record("c2", "Crest Hospital", "Delhi")];
    expect(suggestMatches({ name: "Crest Hospital", city: "Pune" }, records)).toEqual([{ crmId: "c1", name: "Crest Hospitals", city: "Pune", exact: true }]);
    expect(suggestMatches({ name: "Crest Hospital", city: "Pune" }, records, ["c1"])).toEqual([]);
  });

  it("does not link one CRM hospital to two website hospitals", async () => {
    await confirmMatch(db, "h1", "c1", "u1", NOW);
    await expect(confirmMatch(db, "h2", "c1", "u1", NOW)).rejects.toThrow("already linked");
  });

  it("sends a hospital that has not signed, with its contact but no payout rule", async () => {
    await db.insert(hospitalAccounts).values({ id: "acc1", hospitalId: "h1", email: "desk@crest.test", phone: "9000000001", contactName: "Asha" });
    const { crm, client } = fakeCrm([]);
    expect((await sendHospitalToCrm(db, client, "h1", "u1", NOW)).ok).toBe(true);
    expect(crm.createHospital).toHaveBeenCalledWith(expect.objectContaining({ name: "Crest Hospital", contactPerson: "Asha", contactPhone: "9000000001", contactEmail: "desk@crest.test" }));
    expect(crm.createPayout).not.toHaveBeenCalled();
  });

  it("creates the hospital and one payout rule, and does not create it twice", async () => {
    await accept("h1");
    await complete("h1");
    const first = fakeCrm([]);
    expect((await sendHospitalToCrm(db, first.client, "h1", "u1", NOW)).ok).toBe(true);
    expect(first.crm.createHospital).toHaveBeenCalledTimes(1);
    expect(first.crm.createPayout).toHaveBeenCalledWith("new-1", 10, expect.any(String));

    const again = fakeCrm([], 1);
    await sendHospitalToCrm(db, again.client, "h1", "u1", NOW);
    expect(again.crm.createHospital).not.toHaveBeenCalled();
    expect(again.crm.createPayout).not.toHaveBeenCalled();
  });

  it("leaves two different rates for a person to enter", async () => {
    await accept("h1");
    await complete("h1", { internationalPercent: 15 });
    const { crm, client } = fakeCrm([]);
    const result = await sendHospitalToCrm(db, client, "h1", "u1", NOW);
    expect(crm.createPayout).not.toHaveBeenCalled();
    expect(result.message).toContain("15%");
  });

  it("asks a person first when the CRM has a similar hospital", async () => {
    await accept("h1");
    const { crm, client } = fakeCrm([record("c9", "Crest Heart Hospital", "Pune")]);
    await expect(sendHospitalToCrm(db, client, "h1", "u1", NOW)).rejects.toThrow("similar");
    expect(crm.createHospital).not.toHaveBeenCalled();
    await rejectMatch(db, "h1", "c9", "u1", NOW);
    expect((await sendHospitalToCrm(db, client, "h1", "u1", NOW)).ok).toBe(true);
  });

  it("records a failed send so the daily run tries again", async () => {
    await accept("h1");
    const { crm, client } = fakeCrm([]);
    crm.createHospital.mockRejectedValueOnce(new CrmError("The CRM did not respond"));
    expect((await sendHospitalToCrm(db, client, "h1", "u1", NOW)).ok).toBe(false);
    expect((await runCrmCheck(db, client, NOW)).retried).toBe(1);
    const [sync] = await db.select().from(hospitalCrmSync).where(eq(hospitalCrmSync.hospitalId, "h1"));
    expect(sync.pushStatus).toBe("sent");
  });

  it("copies the CRM contact desk and notes a different name", async () => {
    await confirmMatch(db, "h1", "c1", "u1", NOW);
    const result = await runCrmCheck(db, fakeCrm([record("c1", "Crest Multispeciality", "Pune")]).client, NOW);
    expect(result).toMatchObject({ checked: 1, mismatched: 1 });
    const [sync] = await db.select().from(hospitalCrmSync).where(eq(hospitalCrmSync.hospitalId, "h1"));
    expect(sync).toMatchObject({ crmContactPerson: "Desk", mismatch: "Name in the CRM: Crest Multispeciality" });
  });
});
