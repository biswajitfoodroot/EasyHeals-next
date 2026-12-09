-- Files patients attach to an enquiry. Kept in step with src/db/mt-schema.ts. A new table only: nothing existing changes.
CREATE TABLE IF NOT EXISTS mt_enquiry_files (
  id TEXT PRIMARY KEY NOT NULL,
  phone_hash TEXT NOT NULL,
  enquiry_id TEXT,
  pathname TEXT NOT NULL,
  url TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  crm_delivered_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_enquiry_files_phone_idx ON mt_enquiry_files (phone_hash, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mt_enquiry_files_enquiry_idx ON mt_enquiry_files (enquiry_id);
