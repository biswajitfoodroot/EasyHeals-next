-- Whether the enquirer confirmed their WhatsApp number with a code. Kept in step with src/db/mt-schema.ts.
-- Only adds an empty column: existing enquiries (made before confirmation existed) read as not confirmed.
ALTER TABLE mt_enquiries ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0;
