/** Tables of the hospital onboarding pipeline; created by drizzle/patches/0004_hospital_onboarding.sql. */
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const hospitalNetworkTerms = sqliteTable("hospital_network_terms", {
  hospitalId: text("hospital_id").primaryKey(),
  domestic: integer("domestic", { mode: "boolean" }).notNull().default(true),
  international: integer("international", { mode: "boolean" }).notNull().default(true),
  domesticPercent: real("domestic_percent"),
  internationalPercent: real("international_percent"),
  services: text("services"),
  deskContact: text("desk_contact"),
  answerHours: text("answer_hours"),
  patientPromises: text("patient_promises"),
  validFrom: text("valid_from"),
  validUntil: text("valid_until"),
  documentUrl: text("document_url"),
  documentName: text("document_name"),
  documentType: text("document_type"),
  documentUploadedAt: integer("document_uploaded_at", { mode: "timestamp_ms" }),
  updatedBy: text("updated_by"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});

export const hospitalOutreach = sqliteTable("hospital_outreach", {
  hospitalId: text("hospital_id").primaryKey(),
  stage: text("stage").notNull().default("listed"),
  advisorUserId: text("advisor_user_id"),
  lastContactAt: integer("last_contact_at", { mode: "timestamp_ms" }),
  nextFollowUpAt: integer("next_follow_up_at", { mode: "timestamp_ms" }),
  declinedReason: text("declined_reason"),
  updatedBy: text("updated_by"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});

export const hospitalOutreachActivities = sqliteTable("hospital_outreach_activities", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  hospitalId: text("hospital_id").notNull(),
  kind: text("kind").notNull(),
  note: text("note"),
  actorUserId: text("actor_user_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const hospitalCrmSync = sqliteTable("hospital_crm_sync", {
  hospitalId: text("hospital_id").primaryKey(),
  rejectedCrmIds: text("rejected_crm_ids", { mode: "json" }).$type<string[]>().notNull().default([]),
  crmName: text("crm_name"),
  crmCity: text("crm_city"),
  crmContactPerson: text("crm_contact_person"),
  crmContactPhone: text("crm_contact_phone"),
  crmContactEmail: text("crm_contact_email"),
  mismatch: text("mismatch"),
  /** pending | sent | failed */
  pushStatus: text("push_status"),
  pushAttempts: integer("push_attempts").notNull().default(0),
  pushMessage: text("push_message"),
  pushedAt: integer("pushed_at", { mode: "timestamp_ms" }),
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
  updatedBy: text("updated_by"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});
