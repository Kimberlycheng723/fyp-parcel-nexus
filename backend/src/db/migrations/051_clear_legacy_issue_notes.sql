BEGIN;

-- Removing legacy notes must not change the issues' activity timestamps.
ALTER TABLE disputes DISABLE TRIGGER set_disputes_updated_at;

UPDATE disputes
SET guard_response = NULL, admin_resolution_notes = NULL
WHERE guard_response IS NOT NULL OR admin_resolution_notes IS NOT NULL;

ALTER TABLE disputes ENABLE TRIGGER set_disputes_updated_at;

COMMIT;
