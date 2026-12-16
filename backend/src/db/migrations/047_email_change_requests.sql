BEGIN;

-- Pending sign-in email changes. The current email stays in users.email until the
-- new address is verified, so the user can keep signing in during the change.
CREATE TABLE IF NOT EXISTS email_change_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
  new_email TEXT NOT NULL,
  previous_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  requested_by UUID REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT email_change_requests_source_check CHECK (source IN ('SELF', 'MANAGEMENT')),
  CONSTRAINT email_change_requests_single_outcome_check CHECK (completed_at IS NULL OR cancelled_at IS NULL)
);

-- Only one open request per account; a new request or resend replaces the old link.
CREATE UNIQUE INDEX IF NOT EXISTS email_change_requests_one_open_idx
  ON email_change_requests(user_id)
  WHERE completed_at IS NULL AND cancelled_at IS NULL;

CREATE INDEX IF NOT EXISTS email_change_requests_new_email_idx
  ON email_change_requests(LOWER(new_email));

COMMIT;
