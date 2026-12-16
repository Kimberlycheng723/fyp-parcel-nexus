BEGIN;

ALTER TABLE dispute_messages
  ADD COLUMN IF NOT EXISTS photo_filename TEXT,
  ADD COLUMN IF NOT EXISTS photo_mime_type TEXT;

ALTER TABLE dispute_messages DROP CONSTRAINT IF EXISTS dispute_messages_message_check;
ALTER TABLE dispute_messages ADD CONSTRAINT dispute_messages_message_check CHECK (
  CHAR_LENGTH(BTRIM(message)) <= 2000
  AND (CHAR_LENGTH(BTRIM(message)) >= 1 OR photo_filename IS NOT NULL)
  AND (
    (photo_filename IS NULL AND photo_mime_type IS NULL)
    OR (photo_filename IS NOT NULL AND photo_mime_type IS NOT NULL
      AND photo_mime_type IN ('image/jpeg', 'image/png') AND NOT is_resolution)
  )
);

COMMIT;
