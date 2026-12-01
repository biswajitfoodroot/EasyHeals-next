-- Delivery of enquiries to the CRM. Kept in step with src/db/mt-schema.ts.
CREATE TABLE IF NOT EXISTS mt_crm_deliveries (
  enquiry_id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  crm_lead_id TEXT,
  crm_ref TEXT,
  match TEXT,
  previous_ref TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  locked_until INTEGER,
  last_error TEXT,
  delivered_at INTEGER,
  crm_status TEXT,
  crm_handler TEXT,
  crm_synced_at INTEGER,
  crm_missing INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_crm_deliveries_due_idx ON mt_crm_deliveries (state, next_attempt_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_crm_deliveries_sync_idx ON mt_crm_deliveries (state, crm_synced_at);
