/**
 * A patient's phone number on file.
 *
 * Booking needs one: without it the hospital team cannot reach the patient and the request cannot be
 * sent to the CRM. A patient who signed in with Google has none until they add and confirm one.
 */
import { and, eq, ne } from "drizzle-orm";

import { patients } from "@/db/schema";
import type { db as AppDb } from "@/db/client";
import { requeueUnusableForPatient } from "@/lib/crm/domestic-delivery";
import { decryptPhone, encryptPhone, hashPhone } from "@/lib/security/encryption";
import { normalisePhone } from "@/lib/sign-in/codes";

type Db = typeof AppDb;

/** True when the patient has a number that can be read back and looks like a real one. */
export async function patientHasValidPhone(db: Db, patientId: string): Promise<boolean> {
  const [row] = await db.select({ phoneEncrypted: patients.phoneEncrypted }).from(patients).where(eq(patients.id, patientId)).limit(1);
  if (!row?.phoneEncrypted) return false;
  try {
    return normalisePhone(decryptPhone(row.phoneEncrypted)) !== null;
  } catch {
    return false;
  }
}

/** True when a different patient account already holds this number (each number belongs to one account). */
export async function phoneHeldByOther(db: Db, patientId: string, phone: string): Promise<boolean> {
  const [owner] = await db.select({ id: patients.id }).from(patients).where(and(eq(patients.phoneHash, hashPhone(phone)), ne(patients.id, patientId))).limit(1);
  return !!owner;
}

export type SavePhoneResult =
  | { ok: true; phone: string; requeued: number }
  | { ok: false; reason: "invalid" | "in_use" | "not_found" };

/**
 * Saves a confirmed phone number for a patient and puts their earlier stuck requests back in the queue.
 * A number already held by a different patient account is refused (each number belongs to one account).
 */
export async function savePatientPhone(db: Db, patientId: string, rawPhone: string): Promise<SavePhoneResult> {
  const phone = normalisePhone(rawPhone);
  if (!phone) return { ok: false, reason: "invalid" };

  if (await phoneHeldByOther(db, patientId, phone)) return { ok: false, reason: "in_use" };
  const phoneHash = hashPhone(phone);

  const updated = await db
    .update(patients)
    .set({ phoneHash, phoneEncrypted: encryptPhone(phone) })
    .where(eq(patients.id, patientId))
    .returning({ id: patients.id });
  if (!updated.length) return { ok: false, reason: "not_found" };

  return { ok: true, phone, requeued: await requeueUnusableForPatient(db, patientId) };
}
