BEGIN;

ALTER TABLE dispute_messages ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS dispute_collaborators (
  dispute_id UUID NOT NULL REFERENCES disputes(dispute_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  invited_by_user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at TIMESTAMPTZ,
  PRIMARY KEY (dispute_id, user_id)
);
CREATE INDEX IF NOT EXISTS dispute_collaborators_user_idx ON dispute_collaborators(user_id, dispute_id);
CREATE TABLE IF NOT EXISTS dispute_message_mentions (
  message_id UUID NOT NULL REFERENCES dispute_messages(message_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
  PRIMARY KEY (message_id, user_id)
);

INSERT INTO dispute_collaborators(dispute_id, user_id, invited_by_user_id, joined_at)
SELECT d.dispute_id, u.user_id, u.user_id, d.updated_at
FROM disputes d JOIN users u ON u.user_id = d.assigned_staff_user_id
WHERE u.role IN ('ADMIN', 'GUARD')
ON CONFLICT DO NOTHING;

COMMIT;
