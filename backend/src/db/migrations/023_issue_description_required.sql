BEGIN;

ALTER TABLE disputes DROP CONSTRAINT IF EXISTS disputes_description_check;
ALTER TABLE disputes ADD CONSTRAINT disputes_description_check CHECK (
  CHAR_LENGTH(BTRIM(description)) BETWEEN 1 AND 4000
);

COMMIT;
