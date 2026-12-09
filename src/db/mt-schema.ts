/**
 * Medical tourism tables. All are new; no existing table is changed.
 * SQL for them is in drizzle/mt/0001_medical_tourism.sql — keep the two in step.
 *
 * Patient name, phone, email and coordinator notes are stored encrypted.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });
const createdAt = () => timestamp("created_at").notNull().default(sql`(unixepoch() * 1000)`);
const updatedAt = () => timestamp("updated_at").notNull().default(sql`(unixepoch() * 1000)`);

export const mtEnquiries = sqliteTable(
  "mt_enquiries",
  {
    id: id(),
    ref: text("ref").notNull(),
    nameEnc: text("name_enc").notNull(),
    phoneEnc: text("phone_enc").notNull(),
    phoneHash: text("phone_hash").notNull(),
    emailEnc: text("email_enc"),
    /** the patient's own note about their need, encrypted; shown to the coordinator in the CRM remark */
    messageEnc: text("message_enc"),
    country: text("country").notNull(),
    treatment: text("treatment").notNull(),
    channel: text("channel").notNull(),
    preferredTime: text("preferred_time"),
    timeZone: text("time_zone"),
    needs: text("needs", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    /** transplant and fertility: hospital-led, no price shown */
    restricted: integer("restricted", { mode: "boolean" }).notNull().default(false),
    /** the hospital card the enquiry was made from: id, and name and city as they were then */
    hospitalId: text("hospital_id"),
    hospitalName: text("hospital_name"),
    hospitalCity: text("hospital_city"),
    language: text("language").notNull().default("en"),
    status: text("status").notNull().default("new"),
    assignedUserId: text("assigned_user_id"),
    replyDueAt: timestamp("reply_due_at").notNull(),
    firstRepliedAt: timestamp("first_replied_at"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    landingPath: text("landing_path"),
    referrerHost: text("referrer_host"),
    ipHash: text("ip_hash").notNull(),
    consentVersion: text("consent_version").notNull(),
    consentAt: timestamp("consent_at").notNull(),
    /** the WhatsApp code was confirmed; false when the patient continued without it */
    phoneVerified: integer("phone_verified", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("mt_enquiries_ref_idx").on(table.ref),
    index("mt_enquiries_status_idx").on(table.status, table.createdAt),
    index("mt_enquiries_phone_idx").on(table.phoneHash, table.createdAt),
    index("mt_enquiries_ip_idx").on(table.ipHash, table.createdAt),
  ],
);

export const mtEnquiryEvents = sqliteTable(
  "mt_enquiry_events",
  {
    id: id(),
    enquiryId: text("enquiry_id").notNull().references(() => mtEnquiries.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    detail: text("detail"),
    noteEnc: text("note_enc"),
    actorUserId: text("actor_user_id"),
    createdAt: createdAt(),
  },
  (table) => [index("mt_enquiry_events_enquiry_idx").on(table.enquiryId, table.createdAt)],
);

/**
 * Delivery of an enquiry to the CRM, and what the CRM last reported about it.
 * No foreign key: the row is written just before its enquiry, so that a saved
 * enquiry can never be left out of the queue. SQL: drizzle/mt/0002_crm_delivery.sql.
 */
export const mtCrmDeliveries = sqliteTable(
  "mt_crm_deliveries",
  {
    enquiryId: text("enquiry_id").primaryKey(),
    state: text("state").notNull().default("pending"),
    crmLeadId: text("crm_lead_id"),
    crmRef: text("crm_ref"),
    match: text("match"),
    previousRef: text("previous_ref"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at").notNull(),
    lockedUntil: timestamp("locked_until"),
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at"),
    crmStatus: text("crm_status"),
    crmHandler: text("crm_handler"),
    crmSyncedAt: timestamp("crm_synced_at"),
    crmMissing: integer("crm_missing", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("mt_crm_deliveries_due_idx").on(table.state, table.nextAttemptAt),
    index("mt_crm_deliveries_sync_idx").on(table.state, table.crmSyncedAt),
  ],
);

export type MtAccreditation = { type: "NABH" | "JCI"; number?: string; validUntil: string; verifiedOn: string };

export const mtHospitalProfiles = sqliteTable("mt_hospital_profiles", {
  /** id in the existing hospitals table */
  hospitalId: text("hospital_id").primaryKey(),
  ready: integer("ready", { mode: "boolean" }).notNull().default(false),
  consentBy: text("consent_by"),
  consentOn: text("consent_on"),
  deskPhone: text("desk_phone"),
  deskEmail: text("desk_email"),
  languages: text("languages", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  services: text("services", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  accreditations: text("accreditations", { mode: "json" }).$type<MtAccreditation[]>().notNull().default(sql`'[]'`),
  updatedByUserId: text("updated_by_user_id"),
  updatedAt: updatedAt(),
});

export const mtPriceRanges = sqliteTable(
  "mt_price_ranges",
  {
    id: id(),
    hospitalId: text("hospital_id").notNull(),
    treatmentId: text("treatment_id").notNull(),
    minAmount: integer("min_amount").notNull(),
    maxAmount: integer("max_amount").notNull(),
    currency: text("currency").notNull().default("INR"),
    inclusions: text("inclusions").notNull(),
    exclusions: text("exclusions").notNull(),
    approvedBy: text("approved_by").notNull(),
    approvedOn: text("approved_on").notNull(),
    validUntil: text("valid_until").notNull(),
    updatedByUserId: text("updated_by_user_id"),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("mt_price_ranges_unique_idx").on(table.hospitalId, table.treatmentId)],
);

export const mtPartners = sqliteTable(
  "mt_partners",
  {
    id: id(),
    countryId: text("country_id").notNull(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    languages: text("languages").notNull(),
    phone: text("phone").notNull(),
    whatsapp: text("whatsapp"),
    email: text("email"),
    authorisedOn: text("authorised_on").notNull(),
    consentOn: text("consent_on").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    updatedByUserId: text("updated_by_user_id"),
    updatedAt: updatedAt(),
  },
  (table) => [index("mt_partners_country_idx").on(table.countryId, table.active)],
);

/** Requests from people who want to become a local partner. Contact details are encrypted. */
export const mtPartnerRequests = sqliteTable(
  "mt_partner_requests",
  {
    id: id(),
    ref: text("ref").notNull(),
    nameEnc: text("name_enc").notNull(),
    organisation: text("organisation"),
    countryId: text("country_id").notNull(),
    city: text("city").notNull(),
    languages: text("languages").notNull(),
    phoneEnc: text("phone_enc").notNull(),
    phoneHash: text("phone_hash").notNull(),
    emailEnc: text("email_enc"),
    messageEnc: text("message_enc"),
    status: text("status").notNull().default("new"),
    ipHash: text("ip_hash").notNull(),
    consentVersion: text("consent_version").notNull(),
    consentAt: timestamp("consent_at").notNull(),
    reviewedByUserId: text("reviewed_by_user_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("mt_partner_requests_ref_idx").on(table.ref),
    index("mt_partner_requests_status_idx").on(table.status, table.createdAt),
    index("mt_partner_requests_ip_idx").on(table.ipHash, table.createdAt),
  ],
);

export const mtReplyTemplates = sqliteTable("mt_reply_templates", {
  key: text("key").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  updatedByUserId: text("updated_by_user_id"),
  updatedAt: updatedAt(),
});

/**
 * Prescriptions and reports a patient attached to an enquiry (private blob storage). A file is stored when
 * the WhatsApp number is verified, belongs to that number until an enquiry claims it, and is sent to the
 * CRM's Docs tab with the lead. SQL: drizzle/mt/0004_enquiry_files.sql.
 */
export const mtEnquiryFiles = sqliteTable(
  "mt_enquiry_files",
  {
    id: id(),
    phoneHash: text("phone_hash").notNull(),
    enquiryId: text("enquiry_id"),
    pathname: text("pathname").notNull(),
    url: text("url").notNull(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    crmDeliveredAt: timestamp("crm_delivered_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("mt_enquiry_files_phone_idx").on(table.phoneHash, table.createdAt),
    index("mt_enquiry_files_enquiry_idx").on(table.enquiryId),
  ],
);
