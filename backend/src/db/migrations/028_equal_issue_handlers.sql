BEGIN;

ALTER TABLE dispute_collaborators ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;
ALTER TABLE dispute_collaborators ADD COLUMN IF NOT EXISTS ended_action TEXT;
ALTER TABLE dispute_status_history ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'STATUS_CHANGED';
ALTER TABLE dispute_status_history ADD COLUMN IF NOT EXISTS subject_user_id UUID REFERENCES users(user_id);
ALTER TABLE dispute_status_history ADD COLUMN IF NOT EXISTS reason TEXT;

ALTER TABLE dispute_messages ADD COLUMN IF NOT EXISTS resolution_cycle INTEGER NOT NULL DEFAULT 0;
DROP INDEX IF EXISTS dispute_messages_one_resolution_idx;
CREATE UNIQUE INDEX IF NOT EXISTS dispute_messages_resolution_cycle_idx
  ON dispute_messages(dispute_id, resolution_cycle) WHERE is_resolution;

CREATE OR REPLACE FUNCTION enforce_issue_handler_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE occupied INTEGER;
BEGIN
  IF NEW.ended_at IS NOT NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM disputes WHERE dispute_id = NEW.dispute_id FOR UPDATE;
  SELECT COUNT(*) INTO occupied FROM dispute_collaborators dc JOIN users u ON u.user_id = dc.user_id
    WHERE dc.dispute_id = NEW.dispute_id AND dc.user_id <> NEW.user_id AND dc.ended_at IS NULL
      AND u.status = 'ACTIVE' AND u.role IN ('ADMIN', 'GUARD');
  IF occupied >= 5 THEN RAISE EXCEPTION 'ISSUE_HANDLER_LIMIT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS issue_handler_capacity ON dispute_collaborators;
CREATE TRIGGER issue_handler_capacity BEFORE INSERT OR UPDATE OF ended_at, joined_at ON dispute_collaborators
  FOR EACH ROW EXECUTE FUNCTION enforce_issue_handler_capacity();

CREATE OR REPLACE FUNCTION invalidate_closed_issue_invitations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'RESOLVED' AND OLD.status IS DISTINCT FROM NEW.status THEN
    WITH invalidated AS (
      UPDATE dispute_collaborators SET ended_at = clock_timestamp(), ended_action = 'ISSUE_CLOSED'
      WHERE dispute_id = NEW.dispute_id AND joined_at IS NULL AND ended_at IS NULL RETURNING user_id
    ) INSERT INTO dispute_status_history(dispute_id, previous_status, new_status, actor_user_id, subject_user_id, action, note, created_at)
      SELECT NEW.dispute_id, NEW.status, NEW.status, NULLIF(current_setting('app.issue_actor', TRUE), '')::uuid,
        user_id, 'INVITATION_INVALIDATED', 'Invitation invalidated because the issue was closed.', clock_timestamp() FROM invalidated;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS closed_issue_invitations ON disputes;
CREATE TRIGGER closed_issue_invitations AFTER UPDATE OF status ON disputes
  FOR EACH ROW EXECUTE FUNCTION invalidate_closed_issue_invitations();

CREATE OR REPLACE FUNCTION invalidate_inactive_issue_memberships() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.status <> 'ACTIVE' OR NEW.role NOT IN ('ADMIN', 'GUARD')) AND
    (OLD.status IS DISTINCT FROM NEW.status OR OLD.role IS DISTINCT FROM NEW.role) THEN
    WITH invalidated AS (
      UPDATE dispute_collaborators SET ended_at = clock_timestamp(), ended_action = 'ACCOUNT_INACTIVE'
      WHERE user_id = NEW.user_id AND ended_at IS NULL RETURNING dispute_id, joined_at
    ) INSERT INTO dispute_status_history(dispute_id, previous_status, new_status, subject_user_id, action, note, created_at)
      SELECT d.dispute_id, d.status, d.status, NEW.user_id, 'MEMBERSHIP_INVALIDATED',
        concat_ws(' ', NEW.first_name, NEW.last_name) || CASE WHEN i.joined_at IS NULL
          THEN ': invitation invalidated because the staff account is no longer active.'
          ELSE ': handler removed because the staff account is no longer active.' END, clock_timestamp()
      FROM invalidated i JOIN disputes d ON d.dispute_id = i.dispute_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS inactive_issue_memberships ON users;
CREATE TRIGGER inactive_issue_memberships AFTER UPDATE OF status, role ON users
  FOR EACH ROW EXECUTE FUNCTION invalidate_inactive_issue_memberships();

UPDATE dispute_collaborators dc SET ended_at = clock_timestamp(), ended_action = 'ACCOUNT_INACTIVE'
  FROM users u WHERE u.user_id = dc.user_id AND dc.ended_at IS NULL
    AND (u.status <> 'ACTIVE' OR u.role NOT IN ('ADMIN', 'GUARD'));
UPDATE dispute_collaborators dc SET ended_at = clock_timestamp(), ended_action = 'ISSUE_CLOSED'
  FROM disputes d WHERE d.dispute_id = dc.dispute_id AND d.status = 'RESOLVED'
    AND dc.joined_at IS NULL AND dc.ended_at IS NULL;

COMMIT;
