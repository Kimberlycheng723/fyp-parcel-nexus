BEGIN;

ALTER TABLE dispute_messages ADD COLUMN IF NOT EXISTS is_resolution BOOLEAN NOT NULL DEFAULT FALSE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'dispute_messages' AND column_name = 'resolution_cycle') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS dispute_messages_one_resolution_idx
      ON dispute_messages(dispute_id) WHERE is_resolution;
  END IF;
END $$;

COMMIT;
