ALTER TABLE dispute_evidence
  DROP CONSTRAINT IF EXISTS dispute_evidence_mime_type_check,
  ADD CONSTRAINT dispute_evidence_mime_type_check CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp'));
