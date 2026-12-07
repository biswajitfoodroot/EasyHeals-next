/** Website appointment and callback requests reach the CRM exactly once (register I1, I2), on a scratch database. */
import { createClient } from "@libsql/client";
import { getTableColumns, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  // throwaway test values, never used outside this file
  process.env.ENCRYPTION_KEY = "11".repeat(32);
  process.env.PHONE_SALT = "test-salt";
});

import { appointments, doctors, hospitals, leads, outboxEvents, patients } from "@/db/schema";
import { runDomesticCrmCycle } from "@/lib/crm/domestic-delivery";
import { CrmError, type CrmClient, type CrmLead } from "@/lib/medical-tourism/server/crm-client";
import { encryptPhone } from "@/lib/security/encryption";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;
const NOW = new Date("2026-12-07T10:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).getTime();

function fakeCrm(existing: Partial<CrmLead>[] = [], failWith?: Error) {
  const created: Record<string, unknown>[] = [];
  const crm = {
    search: async () => { if (failWith) throw failWith; return existing as CrmLead[]; },
    create: async (lead: Record<string, unknown>) => { created.push(lead); return { ok: true as const, id: `crm-${created.length}`, refId: `EH-10${created.length}` }; },
    hospitals: async () => [{ id: "crm-h1", name: "City Care Hospital", city: "Pune" }],
    remarks: async () => [],
    userId: () => "u",
  } as unknown as CrmClient;
  return { crm, created };
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  for (const table of [outboxEvents, appointments, patients, doctors, hospitals, leads]) {
    const columns = Object.values(getTableColumns(table)).map((c) => `"${c.name}"`);
    await client.execute(`CREATE TABLE ${getTableName(table)} (${columns.join(", ")})`);
  }
  await db.run(sql`INSERT INTO hospitals (id, name, slug, city) VALUES ('h1', 'City Care Hospital', 'city-care', 'Pune')`);
  await db.run(sql`INSERT INTO doctors (id, full_name, slug) VALUES ('d1', 'Dr Rao', 'dr-rao')`);
  await db.run(sql`INSERT INTO patients (id, phone_hash, phone_encrypted, google_name, city) VALUES ('p1', 'hash1', ${encryptPhone("+919812345678")}, 'Asha Patil', 'Nashik')`);
  await db.run(sql`INSERT INTO patients (id, phone_hash, display_alias) VALUES ('p-nophone', 'hash2', 'No Phone')`);
});

const appointment = (id: string, status = "requested", patientId = "p1") =>
  db.run(sql`INSERT INTO appointments (id, patient_id, doctor_id, hospital_id, type, status, scheduled_at, patient_notes) VALUES (${id}, ${patientId}, 'd1', 'h1', 'in_person', ${status}, ${NOW.getTime() + 86_400_000}, 'knee pain')`);
const event = (id: string, topic: string, payload: object, createdAt = daysAgo(1)) =>
  db.run(sql`INSERT INTO outbox_events (id, topic, payload, status, retry_count, available_at, created_at) VALUES (${id}, ${topic}, ${JSON.stringify(payload)}, 'pending', 0, ${createdAt}, ${createdAt})`);
const statusOf = async (id: string) => (await db.select().from(outboxEvents).where(sql`id = ${id}`))[0];

describe("sending requests to the CRM", () => {
  it("makes one lead from a requested appointment, with hospital, doctor and the patient's note", async () => {
    await appointment("apt-aaaa1111");
    await event("e1", "appointment.created", { appointmentId: "apt-aaaa1111", patientId: "p1" });
    const { crm, created } = fakeCrm();
    const result = await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(result).toMatchObject({ delivered: 1, skipped: 0, delayed: 0 });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ name: "Asha Patil", phone: "9812345678", countryCode: "+91", hospitalId: "crm-h1", source: "website", status: "new", city: "Nashik" });
    expect(String(created[0].notes)).toMatch(/^Website appointment request APT-apt-aaaa/);
    expect(String(created[0].notes)).toContain("Doctor: Dr Rao");
    expect(String(created[0].notes)).toContain("knee pain");
    expect((await statusOf("e1")).status).toBe("processed");
  });

  it("one request with several events becomes one lead and all its events finish together", async () => {
    await appointment("apt-bbbb2222");
    await event("e1", "appointment.created", { appointmentId: "apt-bbbb2222", patientId: "p1" });
    await event("e2", "appointment.booked", { appointmentId: "apt-bbbb2222", patientId: "p1" });
    const { crm, created } = fakeCrm();
    await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(created).toHaveLength(1);
    expect((await statusOf("e1")).status).toBe("processed");
    expect((await statusOf("e2")).status).toBe("processed");
  });

  it("does not make a second lead when the CRM already holds this request (a retry after an unclear failure)", async () => {
    await appointment("apt-cccc3333");
    await event("e1", "appointment.created", { appointmentId: "apt-cccc3333", patientId: "p1" });
    const { crm, created } = fakeCrm([{ id: "x", refId: "EH-777", name: "Asha Patil", phone: "9812345678", countryCode: "+91", createdAt: "2026-12-06", utmParams: { web_ref: "APT-apt-cccc" } }]);
    const result = await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(created).toHaveLength(0);
    expect(result.delivered).toBe(1);
    expect((await statusOf("e1")).status).toBe("processed");
  });

  it("marks a repeat enquiry from the same person as a RE-QUERY of the earlier lead", async () => {
    await appointment("apt-dddd4444");
    await event("e1", "appointment.created", { appointmentId: "apt-dddd4444", patientId: "p1" });
    const { crm, created } = fakeCrm([{ id: "x", refId: "EH-500", name: "Asha Patil", phone: "9812345678", countryCode: "+91", createdAt: "2026-11-01", utmParams: {} }]);
    await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(String(created[0].notes)).toMatch(/^RE-QUERY of EH-500/);
    expect(created[0]).toMatchObject({ force: true });
  });

  it("remembers a hospital's CRM id after the first match and uses it without searching again", async () => {
    await appointment("apt-ffff6666");
    await event("e1", "appointment.created", { appointmentId: "apt-ffff6666", patientId: "p1" });
    const first = fakeCrm();
    await runDomesticCrmCycle(db, first.crm, { now: NOW });
    const [saved] = await db.select().from(hospitals).where(sql`id = 'h1'`);
    expect(saved.crmHospitalId).toBe("crm-h1");

    await appointment("apt-gggg7777");
    await event("e2", "appointment.created", { appointmentId: "apt-gggg7777", patientId: "p1" });
    const second = fakeCrm();
    let searched = 0;
    (second.crm as unknown as { hospitals: () => Promise<never[]> }).hospitals = async () => { searched++; return []; };
    await runDomesticCrmCycle(db, second.crm, { now: NOW });
    expect(searched).toBe(0);
    expect(second.created[0]).toMatchObject({ hospitalId: "crm-h1" });
  });

  it("sends a website callback request as a lead too", async () => {
    await db.run(sql`INSERT INTO leads (id, patient_id, hospital_id, status, medical_summary) VALUES ('lead-eeee5555', 'p1', 'h1', 'new', 'back pain')`);
    await event("e1", "lead.created", { leadId: "lead-eeee5555", patientId: "p1" });
    const { crm, created } = fakeCrm();
    await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(String(created[0].notes)).toMatch(/^Website callback request CB-lead-eee/);
  });
});

describe("requests that need no CRM lead", () => {
  it("skips cancelled and finished appointments", async () => {
    await appointment("apt-1", "cancelled");
    await appointment("apt-2", "completed");
    await event("e1", "appointment.created", { appointmentId: "apt-1", patientId: "p1" });
    await event("e2", "appointment.booked", { appointmentId: "apt-2", patientId: "p1" });
    const { crm, created } = fakeCrm();
    const result = await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(created).toHaveLength(0);
    expect(result.skipped).toBe(2);
    expect((await statusOf("e1")).status).toBe("skipped");
  });

  it("a request cancelled after it was queued is not sent", async () => {
    await appointment("apt-3", "cancelled");
    await event("e1", "appointment.created", { appointmentId: "apt-3", patientId: "p1" });
    await event("e2", "appointment.cancelled", { appointmentId: "apt-3", patientId: "p1" });
    const { crm, created } = fakeCrm();
    await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(created).toHaveLength(0);
  });

  it("a patient with no phone number is marked failed, never sent", async () => {
    await appointment("apt-4", "requested", "p-nophone");
    await event("e1", "appointment.created", { appointmentId: "apt-4", patientId: "p-nophone" });
    const { crm, created } = fakeCrm();
    const result = await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(created).toHaveLength(0);
    expect(result.unusable).toBe(1);
    expect((await statusOf("e1")).status).toBe("failed");
  });
});

describe("when the CRM cannot be reached", () => {
  it("keeps the request and tries again in five minutes, then hourly; nothing is dropped", async () => {
    await appointment("apt-5");
    await event("e1", "appointment.created", { appointmentId: "apt-5", patientId: "p1" });
    const down = fakeCrm([], new CrmError("The CRM did not respond"));
    const first = await runDomesticCrmCycle(db, down.crm, { now: NOW });
    expect(first.delayed).toBe(1);
    let row = await statusOf("e1");
    expect(row.status).toBe("pending");
    expect(row.retryCount).toBe(1);
    expect(row.availableAt.getTime()).toBe(NOW.getTime() + 5 * 60_000);

    // not yet due: a run now does nothing
    expect(await runDomesticCrmCycle(db, down.crm, { now: new Date(NOW.getTime() + 60_000) })).toMatchObject({ delivered: 0, delayed: 0 });

    // CRM is back: the same request is delivered
    const up = fakeCrm();
    const later = await runDomesticCrmCycle(db, up.crm, { now: new Date(NOW.getTime() + 6 * 60_000) });
    expect(later.delivered).toBe(1);
    row = await statusOf("e1");
    expect(row.status).toBe("processed");
  });
});

describe("old requests", () => {
  it("are left waiting, not sent, beyond the back-fill window", async () => {
    await appointment("apt-old");
    await event("e-old", "appointment.created", { appointmentId: "apt-old", patientId: "p1" }, daysAgo(120));
    const { crm, created } = fakeCrm();
    const result = await runDomesticCrmCycle(db, crm, { now: NOW, backfillDays: 45 });
    expect(created).toHaveLength(0);
    expect(result.waiting).toBe(1);
    expect((await statusOf("e-old")).status).toBe("pending");
    // widening the window sends it
    const wider = await runDomesticCrmCycle(db, crm, { now: NOW, backfillDays: 200 });
    expect(wider.delivered).toBe(1);
  });
});
