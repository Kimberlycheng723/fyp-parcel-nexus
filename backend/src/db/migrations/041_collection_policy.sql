BEGIN;
CREATE TABLE IF NOT EXISTS collection_policy (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  collection_days INTEGER NOT NULL DEFAULT 7 CHECK (collection_days BETWEEN 1 AND 365),
  reminder_days JSONB NOT NULL DEFAULT '[0,3,7]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL,
  CHECK (jsonb_typeof(reminder_days) = 'array' AND jsonb_array_length(reminder_days) = 3)
);
INSERT INTO collection_policy(id) VALUES(TRUE) ON CONFLICT DO NOTHING;
-- Existing parcels retain the previous single-reminder behaviour and deadline.
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS overdue_reminder_days JSONB NOT NULL DEFAULT '[0,null,null]'::jsonb;
COMMIT;
