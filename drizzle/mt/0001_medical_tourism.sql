-- Medical tourism tables (additive only). Matches src/db/mt-schema.ts.
-- Apply with: npx tsx drizzle/mt/apply.ts <database-host>   (see that file)

CREATE TABLE IF NOT EXISTS mt_enquiries (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL,
  name_enc TEXT NOT NULL,
  phone_enc TEXT NOT NULL,
  phone_hash TEXT NOT NULL,
  email_enc TEXT,
  country TEXT NOT NULL,
  treatment TEXT NOT NULL,
  channel TEXT NOT NULL,
  preferred_time TEXT,
  time_zone TEXT,
  needs TEXT NOT NULL DEFAULT '[]',
  restricted INTEGER NOT NULL DEFAULT 0,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'new',
  assigned_user_id TEXT,
  reply_due_at INTEGER NOT NULL,
  first_replied_at INTEGER,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  landing_path TEXT,
  referrer_host TEXT,
  ip_hash TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consent_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS mt_enquiries_ref_idx ON mt_enquiries (ref);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_enquiries_status_idx ON mt_enquiries (status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_enquiries_phone_idx ON mt_enquiries (phone_hash, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_enquiries_ip_idx ON mt_enquiries (ip_hash, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mt_enquiry_events (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES mt_enquiries (id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  detail TEXT,
  note_enc TEXT,
  actor_user_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_enquiry_events_enquiry_idx ON mt_enquiry_events (enquiry_id, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mt_hospital_profiles (
  hospital_id TEXT PRIMARY KEY,
  ready INTEGER NOT NULL DEFAULT 0,
  consent_by TEXT,
  consent_on TEXT,
  desk_phone TEXT,
  desk_email TEXT,
  languages TEXT NOT NULL DEFAULT '[]',
  services TEXT NOT NULL DEFAULT '[]',
  accreditations TEXT NOT NULL DEFAULT '[]',
  updated_by_user_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mt_price_ranges (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL,
  treatment_id TEXT NOT NULL,
  min_amount INTEGER NOT NULL,
  max_amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  inclusions TEXT NOT NULL,
  exclusions TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_on TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  updated_by_user_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS mt_price_ranges_unique_idx ON mt_price_ranges (hospital_id, treatment_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mt_partners (
  id TEXT PRIMARY KEY,
  country_id TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  languages TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp TEXT,
  email TEXT,
  authorised_on TEXT NOT NULL,
  consent_on TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_by_user_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_partners_country_idx ON mt_partners (country_id, active);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mt_partner_requests (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL,
  name_enc TEXT NOT NULL,
  organisation TEXT,
  country_id TEXT NOT NULL,
  city TEXT NOT NULL,
  languages TEXT NOT NULL,
  phone_enc TEXT NOT NULL,
  phone_hash TEXT NOT NULL,
  email_enc TEXT,
  message_enc TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  ip_hash TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  consent_at INTEGER NOT NULL,
  reviewed_by_user_id TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS mt_partner_requests_ref_idx ON mt_partner_requests (ref);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_partner_requests_status_idx ON mt_partner_requests (status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_partner_requests_ip_idx ON mt_partner_requests (ip_hash, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mt_reply_templates (
  key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_by_user_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
