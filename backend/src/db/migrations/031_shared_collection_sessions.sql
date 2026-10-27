BEGIN;
ALTER TABLE collection_verification_evidence ADD COLUMN IF NOT EXISTS included BOOLEAN NOT NULL DEFAULT TRUE;
CREATE TABLE IF NOT EXISTS collection_parcel_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES collection_verification_sessions(session_id),
  parcel_id UUID NOT NULL REFERENCES parcels(parcel_id),
  requested_by UUID NOT NULL REFERENCES users(user_id),
  scanned_tracking_number VARCHAR(120) NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  responded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS collection_parcel_request_pending_idx ON collection_parcel_requests(session_id, parcel_id) WHERE status = 'PENDING';
COMMIT;
