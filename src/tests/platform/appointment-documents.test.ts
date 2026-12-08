/** A patient can share only their own earlier prescriptions and reports when booking. */
import { createClient } from "@libsql/client";
import { getTableColumns, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vitest";

import { appointmentDocuments, healthDocuments } from "@/db/schema";
import { MAX_SHARED_DOCUMENTS, markDocumentSent, shareDocumentsWithAppointment, sharedDocumentsFor } from "@/lib/appointment-documents";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeEach(async () => {
  const client = createClient({ url: ":memory:" });
  db = drizzle(client);
  for (const table of [healthDocuments, appointmentDocuments]) {
    const columns = Object.values(getTableColumns(table)).map((c) => `"${c.name}"`);
    await client.execute(`CREATE TABLE ${getTableName(table)} (${columns.join(", ")})`);
  }
  await client.execute("CREATE UNIQUE INDEX appointment_documents_uq ON appointment_documents (appointment_id, document_id)");
  const doc = (id: string, patient: string) =>
    db.run(sql`INSERT INTO health_documents (id, patient_id, blob_url, file_type, doc_type, title, ai_status) VALUES (${id}, ${patient}, ${"blob://" + id}, 'pdf', 'prescription', ${"Doc " + id}, 'done')`);
  await doc("mine-1", "p1");
  await doc("mine-2", "p1");
  await doc("theirs", "p2");
});

describe("sharing documents with a booking", () => {
  it("records the patient's own documents", async () => {
    expect(await shareDocumentsWithAppointment(db, "apt1", "p1", ["mine-1", "mine-2"])).toBe(2);
    const shared = await sharedDocumentsFor(db, "apt1");
    expect(shared.map((d) => d.id).sort()).toEqual(["mine-1", "mine-2"]);
    expect(shared.every((d) => d.sent === false)).toBe(true);
  });

  it("silently drops another patient's document, so nobody can share what is not theirs", async () => {
    expect(await shareDocumentsWithAppointment(db, "apt1", "p1", ["mine-1", "theirs"])).toBe(1);
    expect((await sharedDocumentsFor(db, "apt1")).map((d) => d.id)).toEqual(["mine-1"]);
    expect(await shareDocumentsWithAppointment(db, "apt2", "p1", ["theirs"])).toBe(0);
    expect(await sharedDocumentsFor(db, "apt2")).toEqual([]);
  });

  it("sharing the same document twice records it once", async () => {
    await shareDocumentsWithAppointment(db, "apt1", "p1", ["mine-1", "mine-1"]);
    await shareDocumentsWithAppointment(db, "apt1", "p1", ["mine-1"]);
    expect(await sharedDocumentsFor(db, "apt1")).toHaveLength(1);
  });

  it("shares nothing when nothing is chosen", async () => {
    expect(await shareDocumentsWithAppointment(db, "apt1", "p1", [])).toBe(0);
  });

  it("keeps to the limit", async () => {
    const ids = Array.from({ length: MAX_SHARED_DOCUMENTS + 5 }, (_, i) => `many-${i}`);
    for (const id of ids) await db.run(sql`INSERT INTO health_documents (id, patient_id, blob_url, file_type, ai_status) VALUES (${id}, 'p1', ${"blob://" + id}, 'pdf', 'done')`);
    expect(await shareDocumentsWithAppointment(db, "apt3", "p1", ids)).toBe(MAX_SHARED_DOCUMENTS);
  });

  it("remembers which documents have reached the CRM", async () => {
    await shareDocumentsWithAppointment(db, "apt1", "p1", ["mine-1", "mine-2"]);
    await markDocumentSent(db, "apt1", "mine-1");
    const shared = Object.fromEntries((await sharedDocumentsFor(db, "apt1")).map((d) => [d.id, d.sent]));
    expect(shared).toEqual({ "mine-1": true, "mine-2": false });
  });
});
