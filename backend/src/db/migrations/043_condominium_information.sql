BEGIN;
CREATE TABLE IF NOT EXISTS condominium_information (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  name TEXT NOT NULL DEFAULT 'GEMS Residences' CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  management_email TEXT NOT NULL DEFAULT 'admin@gemsresidences.com' CHECK (char_length(management_email) BETWEEN 3 AND 254),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES users(user_id) ON DELETE SET NULL
);
INSERT INTO condominium_information(id) VALUES(TRUE) ON CONFLICT DO NOTHING;
COMMIT;
