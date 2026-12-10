-- Hospital onboarding pipeline (network plan items 36-43).
-- New tables only; nothing existing is changed. No foreign keys on purpose, so deleting a hospital
-- elsewhere is never blocked by these tables.

-- What was agreed with a hospital, and which patients it is a network hospital for.
-- A hospital with no row here keeps today's behaviour: network for both.
CREATE TABLE IF NOT EXISTS hospital_network_terms (
  hospital_id TEXT PRIMARY KEY,
  domestic INTEGER NOT NULL DEFAULT 1,
  international INTEGER NOT NULL DEFAULT 1,
  domestic_percent REAL,
  international_percent REAL,
  services TEXT,
  desk_contact TEXT,
  answer_hours TEXT,
  patient_promises TEXT,
  valid_from TEXT,
  valid_until TEXT,
  document_url TEXT,
  document_name TEXT,
  document_type TEXT,
  document_uploaded_at INTEGER,
  updated_by TEXT,
  updated_at INTEGER
)
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS hospital_outreach (
  hospital_id TEXT PRIMARY KEY,
  stage TEXT NOT NULL DEFAULT 'listed',
  advisor_user_id TEXT,
  last_contact_at INTEGER,
  next_follow_up_at INTEGER,
  declined_reason TEXT,
  updated_by TEXT,
  updated_at INTEGER
)
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS hospital_outreach_advisor_idx ON hospital_outreach (advisor_user_id)
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS hospital_outreach_activities (
  id TEXT PRIMARY KEY,
  hospital_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  note TEXT,
  actor_user_id TEXT,
  created_at INTEGER NOT NULL
)
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS hospital_outreach_activities_idx ON hospital_outreach_activities (hospital_id, created_at)
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS hospital_crm_sync (
  hospital_id TEXT PRIMARY KEY,
  rejected_crm_ids TEXT NOT NULL DEFAULT '[]',
  crm_name TEXT,
  crm_city TEXT,
  crm_contact_person TEXT,
  crm_contact_phone TEXT,
  crm_contact_email TEXT,
  mismatch TEXT,
  push_status TEXT,
  push_attempts INTEGER NOT NULL DEFAULT 0,
  push_message TEXT,
  pushed_at INTEGER,
  checked_at INTEGER,
  updated_by TEXT,
  updated_at INTEGER
)
