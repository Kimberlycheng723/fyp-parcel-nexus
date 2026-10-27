CREATE TABLE IF NOT EXISTS parcel_registration_drafts (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB,
  CHECK (payload IS NULL OR jsonb_typeof(payload) = 'object')
);
