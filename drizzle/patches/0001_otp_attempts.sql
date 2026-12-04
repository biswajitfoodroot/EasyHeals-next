-- Phase 1 (A4): wrong-code counter and purpose on sign-in codes. Kept in step with src/db/schema.ts.
-- Only adds columns: existing rows and code keep working.
ALTER TABLE otp_verifications ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE otp_verifications ADD COLUMN purpose TEXT;
