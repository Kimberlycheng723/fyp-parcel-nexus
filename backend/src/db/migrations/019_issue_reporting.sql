BEGIN;

ALTER TABLE disputes ALTER COLUMN parcel_id DROP NOT NULL;
ALTER TABLE disputes
  ADD COLUMN IF NOT EXISTS legacy_issue_type TEXT,
  ADD COLUMN IF NOT EXISTS legacy_dispute_reference TEXT,
  ADD COLUMN IF NOT EXISTS reported_tracking_number TEXT CHECK (char_length(reported_tracking_number) <= 120),
  ADD COLUMN IF NOT EXISTS reported_courier_name TEXT CHECK (char_length(reported_courier_name) <= 120),
  ADD COLUMN IF NOT EXISTS reported_delivery_date DATE,
  ADD COLUMN IF NOT EXISTS reporter_unit_id UUID REFERENCES units(unit_id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS reporter_unit_reference TEXT;

ALTER TABLE disputes DROP CONSTRAINT IF EXISTS disputes_issue_type_check;
-- Taxonomy/reference migration is not new resident or staff activity.
ALTER TABLE disputes DISABLE TRIGGER set_disputes_updated_at;
UPDATE disputes SET legacy_issue_type = COALESCE(legacy_issue_type, issue_type), issue_type = 'OTHER'
  WHERE issue_type NOT IN ('MISSING_PARCEL','INCORRECT_COLLECTION_STATUS','INCORRECT_PARCEL_DETAILS','PARCEL_NOT_IN_SYSTEM','OTHER');
UPDATE disputes SET legacy_dispute_reference = COALESCE(legacy_dispute_reference, dispute_reference),
  dispute_reference = 'ISS-' || substring(dispute_reference FROM 5)
  WHERE dispute_reference LIKE 'DSP-%';
UPDATE disputes d SET reporter_unit_id = resident.unit_id, reporter_unit_reference = u.full_unit_code
  FROM users resident LEFT JOIN units u ON u.unit_id = resident.unit_id
  WHERE resident.user_id = d.resident_user_id AND d.reporter_unit_id IS NULL;
ALTER TABLE disputes ENABLE TRIGGER set_disputes_updated_at;
ALTER TABLE disputes ADD CONSTRAINT disputes_issue_type_check CHECK (
  issue_type IN ('MISSING_PARCEL','INCORRECT_COLLECTION_STATUS','INCORRECT_PARCEL_DETAILS','PARCEL_NOT_IN_SYSTEM','OTHER'));
ALTER TABLE disputes ALTER COLUMN dispute_reference SET DEFAULT
  ('ISS-' || LPAD(nextval('dispute_reference_seq')::text, 6, '0'));
CREATE INDEX IF NOT EXISTS disputes_reported_tracking_idx ON disputes(lower(reported_tracking_number))
  WHERE reported_tracking_number IS NOT NULL;

COMMIT;
