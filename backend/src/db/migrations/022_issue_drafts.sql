CREATE TABLE IF NOT EXISTS issue_drafts (
  user_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  CHECK (payload IS NULL OR jsonb_typeof(payload) = 'object'),
  CHECK (jsonb_typeof(evidence) = 'array' AND jsonb_array_length(evidence) <= 3),
  CHECK (payload IS NOT NULL OR evidence = '[]'::jsonb)
);
