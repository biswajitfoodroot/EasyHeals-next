-- The patient's own free-text note on an enquiry (stored encrypted). Kept in step with src/db/mt-schema.ts.
-- Only adds an empty column: no existing row or table changes.
ALTER TABLE mt_enquiries ADD COLUMN message_enc TEXT;
