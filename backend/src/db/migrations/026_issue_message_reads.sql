BEGIN;

CREATE TABLE IF NOT EXISTS dispute_message_reads (
  message_id UUID NOT NULL REFERENCES dispute_messages(message_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);

COMMIT;
