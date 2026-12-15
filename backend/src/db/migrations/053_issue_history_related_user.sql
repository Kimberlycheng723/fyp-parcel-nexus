-- Issue activity notes name another staff member (handover successor, assigned reviewer).
-- Store that person's account so the activity can show their current name after a rename.
ALTER TABLE dispute_status_history
  ADD COLUMN IF NOT EXISTS related_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL;

-- Only link old notes when nearby audit records agree on the named account.
WITH candidates AS (
  SELECT h.history_id, u.user_id
  FROM dispute_status_history h
  JOIN audit_logs a ON a.entity_type = 'DISPUTE' AND a.entity_id = h.dispute_id
    AND a.actor_user_id IS NOT DISTINCT FROM h.actor_user_id
    AND a.created_at BETWEEN h.created_at - interval '5 seconds' AND h.created_at + interval '5 seconds'
  JOIN users u ON u.user_id::text = CASE
    WHEN h.action = 'LEAVE' AND h.note LIKE 'Handed over %'
      AND a.action = 'Issue Handlers Changed' AND a.metadata->>'collaboration_event' = 'LEAVE'
      AND a.description = h.note
      THEN COALESCE(a.metadata->>'handover_to_user_id', a.metadata->>'responsible_admin_user_id')
    WHEN h.new_status = 'IN_REVIEW_GUARD' AND a.action = 'Issue Status Changed'
      AND a.metadata->>'previous_status' = h.previous_status AND a.metadata->>'new_status' = h.new_status
      AND h.note = 'Started the review and assigned ' || (a.metadata->>'assigned_handler') || '.'
      THEN a.metadata->>'assigned_staff_user_id'
    END
  WHERE h.related_user_id IS NULL
), matched AS (
  SELECT history_id, min(user_id::text)::uuid AS user_id
  FROM candidates
  GROUP BY history_id
  HAVING count(DISTINCT user_id) = 1
)
UPDATE dispute_status_history h SET related_user_id = matched.user_id
FROM matched
WHERE h.history_id = matched.history_id AND h.related_user_id IS NULL;
