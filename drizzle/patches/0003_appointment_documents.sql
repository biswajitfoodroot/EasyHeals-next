-- Earlier prescriptions and reports a patient chooses to share when booking an appointment.
-- A new table only; nothing existing is changed. No foreign keys on purpose, so deleting a document or an
-- appointment elsewhere is never blocked by this table.
CREATE TABLE IF NOT EXISTS appointment_documents (
  appointment_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  shared_at INTEGER DEFAULT (unixepoch() * 1000),
  crm_sent_at INTEGER
)
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS appointment_documents_appt_idx ON appointment_documents (appointment_id)
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS appointment_documents_uq ON appointment_documents (appointment_id, document_id)
