BEGIN;

ALTER TABLE disputes ADD COLUMN IF NOT EXISTS summary TEXT
  CHECK (summary IS NULL OR char_length(btrim(summary)) BETWEEN 1 AND 60);

COMMIT;
