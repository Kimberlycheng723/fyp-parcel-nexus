BEGIN;

ALTER TABLE collection_verification_evidence
  DROP CONSTRAINT IF EXISTS collection_verification_evidence_photo_mime_type_check,
  DROP CONSTRAINT IF EXISTS collection_verification_evidence_photo_filename_check,
  ADD CONSTRAINT collection_verification_evidence_photo_mime_type_check
    CHECK (photo_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  ADD CONSTRAINT collection_verification_evidence_photo_filename_check
    CHECK (photo_filename IS NULL OR photo_filename ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$');

ALTER TABLE dispute_messages
  DROP CONSTRAINT IF EXISTS dispute_messages_message_check,
  ADD CONSTRAINT dispute_messages_message_check CHECK (
    CHAR_LENGTH(BTRIM(message)) <= 2000
    AND (CHAR_LENGTH(BTRIM(message)) >= 1 OR photo_filename IS NOT NULL)
    AND (
      (photo_filename IS NULL AND photo_mime_type IS NULL)
      OR (photo_filename IS NOT NULL AND photo_mime_type IS NOT NULL
        AND photo_mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND NOT is_resolution)
    )
  );

COMMIT;
