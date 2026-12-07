-- Action register E1, E2, E5: the hospital record holds the international patient fields and the CRM hospital id.
-- Added columns only; nothing existing is changed. mt_hospital_profiles is left untouched as a backup for a month.
ALTER TABLE hospitals ADD COLUMN intl_listed INTEGER NOT NULL DEFAULT 0
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_desk_phone TEXT
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_desk_email TEXT
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_languages TEXT NOT NULL DEFAULT '[]'
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_services TEXT NOT NULL DEFAULT '[]'
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_accreditations TEXT NOT NULL DEFAULT '[]'
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_updated_by TEXT
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN intl_updated_at INTEGER
--> statement-breakpoint
ALTER TABLE hospitals ADD COLUMN crm_hospital_id TEXT
--> statement-breakpoint
-- Copy the existing profiles once. A hospital already edited on its own record (intl_updated_at set) is never overwritten.
UPDATE hospitals SET
  intl_listed = COALESCE((SELECT p.ready FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id), 0),
  intl_desk_phone = (SELECT p.desk_phone FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id),
  intl_desk_email = (SELECT p.desk_email FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id),
  intl_languages = COALESCE((SELECT p.languages FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id), '[]'),
  intl_services = COALESCE((SELECT p.services FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id), '[]'),
  intl_accreditations = COALESCE((SELECT p.accreditations FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id), '[]'),
  intl_updated_by = (SELECT p.updated_by_user_id FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id),
  intl_updated_at = (SELECT p.updated_at FROM mt_hospital_profiles p WHERE p.hospital_id = hospitals.id)
WHERE intl_updated_at IS NULL AND id IN (SELECT hospital_id FROM mt_hospital_profiles)
