ALTER TABLE dispute_message_mentions ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS dispute_message_mentions_unread_user_idx
  ON dispute_message_mentions (user_id, message_id) WHERE read_at IS NULL;
