ALTER TABLE parcel_registration_drafts ADD COLUMN IF NOT EXISTS completed_request JSONB;
