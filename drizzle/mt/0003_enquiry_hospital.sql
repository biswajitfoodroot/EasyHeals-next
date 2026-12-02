-- The hospital an enquiry was made about (optional). Kept in step with src/db/mt-schema.ts.
-- Only adds empty columns: no existing row or table changes.
ALTER TABLE mt_enquiries ADD COLUMN hospital_id TEXT;
--> statement-breakpoint
ALTER TABLE mt_enquiries ADD COLUMN hospital_name TEXT;
--> statement-breakpoint
ALTER TABLE mt_enquiries ADD COLUMN hospital_city TEXT;
