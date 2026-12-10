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

import { appointmentDocuments, appointments, consentRecords, doctors, healthDocuments, hospitals, leads, outboxEvents, patients } from "@/db/schema";
import { runDomesticCrmCycle } from "@/lib/crm/domestic-delivery";
import { CrmError, type CrmClient, type CrmLead } from "@/lib/medical-tourism/server/crm-client";
import { createDomesticEnquiry, enquirySchema } from "@/lib/domestic-enquiry";
import { encryptPhone, hashPhone } from "@/lib/security/encryption";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;
const NOW = new Date("2026-12-07T10:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).getTime();

function fakeCrm(existing: Partial<CrmLead>[] = [], failWith?: Error, failUploads = 0) {
  const created: Record<string, unknown>[] = [];
  const uploads: { leadId: string; filename: string; docType: string; mimeType: string }[] = [];
  let uploadFailures = failUploads;
  const crm = {
    search: async () => { if (failWith) throw failWith; return existing as CrmLead[]; },
    create: async (lead: Record<string, unknown>) => {
      created.push(lead);
      const id = `crm-${created.length}`;
      // like the real CRM, the lead can now be found again by its website reference
      existing.push({ id, refId: `EH-10${created.length}`, name: String(lead.name), phone: String(lead.phone), countryCode: String(lead.countryCode), createdAt: "2026-12-08", utmParams: lead.utmParams as Record<string, unknown> });
      return { ok: true as const, id, refId: `EH-10${created.length}` };
    },
    uploadDocument: async (leadId: string, file: { filename: string; docType: string; mimeType: string }) => {
      if (uploadFailures > 0) { uploadFailures--; throw new CrmError("CRM did not accept the document (500)"); }
      uploads.push({ leadId, filename: file.filename, docType: file.docType, mimeType: file.mimeType });
    },
    hospitals: async () => [{ id: "crm-h1", name: "City Care Hospital", city: "Pune" }],
    remarks: async () => [],
    userId: () => "u",
  } as unknown as CrmClient;
  return { crm, created, uploads };
}

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  for (const table of [outboxEvents, appointments, patients, doctors, hospitals, leads, healthDocuments, appointmentDocuments]) {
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

describe("earlier prescriptions and reports the patient shares", () => {
  const share = async (appointmentId: string, documents: { id: string; type?: string; title?: string; fileType?: string }[]) => {
    for (const doc of documents) {
      await db.run(sql`INSERT INTO health_documents (id, patient_id, blob_url, file_type, doc_type, title, ai_status) VALUES (${doc.id}, 'p1', ${"blob://" + doc.id}, ${doc.fileType ?? "pdf"}, ${doc.type ?? "prescription"}, ${doc.title ?? "Knee review"}, 'done')`);
      await db.run(sql`INSERT INTO appointment_documents (appointment_id, document_id) VALUES (${appointmentId}, ${doc.id})`);
    }
  };
  const read = async (url: string) => new TextEncoder().encode(url);
  const sentAt = async (id: string) => (await db.select().from(appointmentDocuments).where(sql`document_id = ${id}`))[0].crmSentAt;

  it("attaches each file to the CRM lead, once, and names them in the lead's remark", async () => {
    await appointment("apt-doc1");
    await share("apt-doc1", [{ id: "d1" }, { id: "d2", type: "lab_report", title: "Blood tests", fileType: "jpg" }]);
    await event("e1", "appointment.created", { appointmentId: "apt-doc1", patientId: "p1" });
    const { crm, created, uploads } = fakeCrm();
    const result = await runDomesticCrmCycle(db, crm, { now: NOW, readDocument: read });
    expect(result.delivered).toBe(1);
    expect(created).toHaveLength(1);
    expect(String(created[0].notes)).toContain("Shared documents (2)");
    expect(uploads).toHaveLength(2);
    expect(uploads.every((u) => u.leadId === "crm-1")).toBe(true);
    expect(uploads.find((u) => u.filename === "Knee review.pdf")).toMatchObject({ docType: "prescription", mimeType: "application/pdf" });
    expect(uploads.find((u) => u.filename === "Blood tests.jpg")).toMatchObject({ docType: "other", mimeType: "image/jpeg" });
    expect(await sentAt("d1")).not.toBeNull();
    expect((await statusOf("e1")).status).toBe("processed");
  });

  it("a request with no shared documents is delivered exactly as before", async () => {
    await appointment("apt-doc2");
    await event("e1", "appointment.created", { appointmentId: "apt-doc2", patientId: "p1" });
    const { crm, created, uploads } = fakeCrm();
    await runDomesticCrmCycle(db, crm, { now: NOW, readDocument: read });
    expect(created).toHaveLength(1);
    expect(uploads).toHaveLength(0);
    expect(String(created[0].notes)).not.toContain("Shared documents");
  });

  it("when the CRM refuses a file, the lead is kept, the request is tried again, and nothing is duplicated", async () => {
    await appointment("apt-doc3");
    await share("apt-doc3", [{ id: "d1" }, { id: "d2", title: "Scan" }]);
    await event("e1", "appointment.created", { appointmentId: "apt-doc3", patientId: "p1" });
    const shared: Partial<CrmLead>[] = [];
    const flaky = fakeCrm(shared, undefined, 1); // the first upload fails once
    const first = await runDomesticCrmCycle(db, flaky.crm, { now: NOW, readDocument: read });
    expect(first.delayed).toBe(1);
    expect((await statusOf("e1")).status).toBe("pending");
    expect(flaky.created).toHaveLength(1);

    const later = await runDomesticCrmCycle(db, flaky.crm, { now: new Date(NOW.getTime() + 6 * 60_000), readDocument: read });
    expect(later.delivered).toBe(1);
    expect(flaky.created).toHaveLength(1); // the lead was found, not created again
    expect(flaky.uploads.map((u) => u.filename).sort()).toEqual(["Knee review.pdf", "Scan.pdf"]); // each file once
    expect((await statusOf("e1")).status).toBe("processed");
  });

  it("gives up on the files, never the lead, after several tries", async () => {
    await appointment("apt-doc4");
    await share("apt-doc4", [{ id: "d1" }]);
    await event("e1", "appointment.created", { appointmentId: "apt-doc4", patientId: "p1" });
    const stubborn = fakeCrm([], undefined, 99);
    let clock = NOW.getTime();
    for (let attempt = 0; attempt < 6; attempt++) {
      clock += 61 * 60_000;
      await runDomesticCrmCycle(db, stubborn.crm, { now: new Date(clock), readDocument: read });
    }
    expect(stubborn.created).toHaveLength(1);
    expect(stubborn.uploads).toHaveLength(0);
    expect((await statusOf("e1")).status).toBe("processed");
  });

  it("a file type the CRM does not take counts as a failure, not a crash", async () => {
    await appointment("apt-doc5");
    await share("apt-doc5", [{ id: "d1", fileType: "heic" }]);
    await event("e1", "appointment.created", { appointmentId: "apt-doc5", patientId: "p1" });
    const { crm, uploads } = fakeCrm();
    const result = await runDomesticCrmCycle(db, crm, { now: NOW, readDocument: read });
    expect(uploads).toHaveLength(0);
    expect(result.delayed).toBe(1);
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

describe("an enquiry from a patient who is not signed in (/enquiry)", () => {
  const input = enquirySchema.parse({ name: "Meena Shah", phone: "098123 45678", city: "Surat", message: "Knee pain, need a doctor", consent: true });

  beforeEach(async () => {
    const columns = Object.values(getTableColumns(consentRecords)).map((c) => `"${c.name}"`);
    await db.run(sql.raw(`CREATE TABLE ${getTableName(consentRecords)} (${columns.join(", ")})`));
  });

  it("reaches the CRM once, with the name and city typed on the form", async () => {
    const first = await createDomesticEnquiry(db, input, "ip", NOW);
    expect((await createDomesticEnquiry(db, input, "ip", NOW)).ref).toBe(first.ref); // pressing Send twice
    const { crm, created } = fakeCrm();
    await runDomesticCrmCycle(db, crm, { now: NOW });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ name: "Meena Shah", city: "Surat", phone: "9812345678", source: "website", medicalIssue: "Knee pain, need a doctor" });
  });

  it("changes nothing already held about a patient with that number", async () => {
    await db.run(sql`UPDATE patients SET phone_hash = ${hashPhone("+919812345678")} WHERE id = 'p1'`);
    await createDomesticEnquiry(db, input, "ip", NOW);
    const [row] = await db.all(sql`SELECT google_name, city FROM patients WHERE id = 'p1'`);
    expect(row).toEqual({ google_name: "Asha Patil", city: "Nashik" });
  });

  it("refuses a number that is not an Indian mobile, and a form without consent", () => {
    expect(enquirySchema.safeParse({ ...input, phone: "12345" }).success).toBe(false);
    expect(enquirySchema.safeParse({ ...input, consent: false }).success).toBe(false);
  });
});
