BEGIN;

ALTER TABLE disputes ADD COLUMN IF NOT EXISTS primary_handler_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;
ALTER TABLE disputes ADD COLUMN IF NOT EXISTS investigation_admin_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;

-- Preserve existing review ownership before switching from equal handlers.
UPDATE disputes d SET primary_handler_user_id = COALESCE(
  (SELECT h.actor_user_id FROM dispute_status_history h JOIN users u ON u.user_id = h.actor_user_id
    WHERE h.dispute_id = d.dispute_id AND h.previous_status = 'OPEN' AND h.new_status = 'IN_REVIEW_GUARD'
      AND u.role IN ('ADMIN', 'GUARD') ORDER BY h.created_at, h.history_id LIMIT 1),
  (SELECT dc.user_id FROM dispute_collaborators dc WHERE dc.dispute_id = d.dispute_id
    AND dc.joined_at IS NOT NULL ORDER BY dc.joined_at, dc.invited_at, dc.user_id LIMIT 1), d.assigned_staff_user_id)
WHERE d.primary_handler_user_id IS NULL AND d.status <> 'OPEN';
UPDATE disputes d SET investigation_admin_user_id =
  (SELECT h.actor_user_id FROM dispute_status_history h JOIN users u ON u.user_id = h.actor_user_id
    WHERE h.dispute_id = d.dispute_id AND h.new_status = 'IN_REVIEW_ADMIN' AND u.role = 'ADMIN'
    ORDER BY h.created_at DESC, h.history_id DESC LIMIT 1)
WHERE d.investigation_admin_user_id IS NULL AND d.status IN ('IN_REVIEW_ADMIN', 'RESOLVED');

WITH assigned AS (
  UPDATE dispute_collaborators dc SET joined_at = clock_timestamp()
  FROM disputes d, users u WHERE dc.dispute_id = d.dispute_id AND dc.user_id = u.user_id
    AND d.status <> 'RESOLVED' AND dc.ended_at IS NULL AND dc.joined_at IS NULL
    AND u.status = 'ACTIVE' AND u.role IN ('ADMIN', 'GUARD')
  RETURNING dc.dispute_id, dc.user_id, dc.invited_by_user_id
) INSERT INTO dispute_status_history(dispute_id, previous_status, new_status, actor_user_id, subject_user_id, action, note)
  SELECT d.dispute_id, d.status, d.status, a.invited_by_user_id, a.user_id, 'HANDLER_ADDED',
    'Pending invitation converted to a handler assignment under the updated workflow.'
  FROM assigned a JOIN disputes d ON d.dispute_id = a.dispute_id;

UPDATE notifications SET title = 'Added to an issue',
  message = 'You are now a handler for this issue. Open the issue to view the details.'
WHERE title = 'Invitation to handle an issue' AND EXISTS (
  SELECT 1 FROM dispute_collaborators dc WHERE dc.dispute_id = notifications.related_dispute_id
    AND dc.user_id = notifications.recipient_user_id AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL);

CREATE OR REPLACE FUNCTION enforce_forward_issue_workflow() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status AND NOT (
    (OLD.status = 'OPEN' AND NEW.status = 'IN_REVIEW_GUARD') OR
    (OLD.status = 'IN_REVIEW_GUARD' AND NEW.status = 'ESCALATED') OR
    (OLD.status = 'ESCALATED' AND NEW.status = 'IN_REVIEW_ADMIN') OR
    (OLD.status = 'IN_REVIEW_ADMIN' AND NEW.status = 'RESOLVED')
  ) THEN RAISE EXCEPTION 'INVALID_ISSUE_TRANSITION' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS forward_issue_workflow ON disputes;
CREATE TRIGGER forward_issue_workflow BEFORE UPDATE OF status ON disputes
  FOR EACH ROW EXECUTE FUNCTION enforce_forward_issue_workflow();

COMMIT;
