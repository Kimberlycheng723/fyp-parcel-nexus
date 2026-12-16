// These fragments use the disputes alias d and a server-owned viewer parameter.
export const issueOpenOverWeek = "d.status <> 'RESOLVED' AND d.created_at < NOW() - INTERVAL '7 days'";

export const issueCollaboratorsSelect = `
  COALESCE((SELECT jsonb_agg(jsonb_build_object('user_id', member.user_id,
    'name', concat_ws(' ', member.first_name, member.last_name), 'role', member.role,
    'profile_photo_updated_at', member.profile_photo_updated_at,
    'is_primary', member.user_id = d.primary_handler_user_id,
    'is_investigation_admin', member.user_id = d.investigation_admin_user_id,
    'joined_at', dc.joined_at, 'invited_at', dc.invited_at, 'invited_by_user_id', dc.invited_by_user_id)
    ORDER BY (member.user_id = d.primary_handler_user_id) DESC, dc.joined_at NULLS LAST, dc.invited_at, member.user_id)
    FROM dispute_collaborators dc JOIN users member ON member.user_id = dc.user_id
    WHERE dc.dispute_id = d.dispute_id AND dc.ended_at IS NULL AND member.role IN ('ADMIN', 'GUARD') AND member.status = 'ACTIVE'), '[]'::jsonb) AS collaborators`;

export const issueLatestActivityTime = `GREATEST(d.updated_at,
  COALESCE((SELECT MAX(dm.created_at) FROM dispute_messages dm WHERE dm.dispute_id = d.dispute_id), d.updated_at),
  COALESCE((SELECT MAX(h.created_at) FROM dispute_status_history h WHERE h.dispute_id = d.dispute_id), d.updated_at))`;

const residentReviewStatuses = "'IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN'";

// Review stages share one public status. Do not expose staff-only transitions or resolution messages twice.
export const residentIssueUpdateJoin = `
  LEFT JOIN LATERAL (
    SELECT kind, event_at
    FROM (
      (SELECT CASE WHEN dm.sender_user_id = d.resident_user_id THEN 'RESIDENT_REPLY' ELSE 'STAFF_REPLY' END AS kind,
        dm.created_at AS event_at, dm.message_id AS event_id, 0 AS priority
        FROM dispute_messages dm
        WHERE dm.dispute_id = d.dispute_id AND NOT dm.is_internal AND NOT dm.is_resolution
        ORDER BY dm.created_at DESC, dm.message_id DESC LIMIT 1)
      UNION ALL
      (SELECT CASE
          WHEN h.previous_status IS NULL THEN CASE WHEN h.actor_user_id = d.resident_user_id THEN 'YOU_REPORTED' ELSE 'REPORTED' END
          WHEN h.previous_status = h.new_status THEN 'RESIDENT_EDIT'
          WHEN h.new_status = 'RESOLVED' THEN 'CLOSED'
          WHEN h.new_status = 'OPEN' THEN 'SUBMITTED'
          ELSE 'IN_REVIEW'
        END, h.created_at, h.history_id, 1
        FROM dispute_status_history h
        WHERE h.dispute_id = d.dispute_id AND (
          h.previous_status IS NULL
          OR (h.previous_status <> h.new_status AND NOT (
            h.previous_status IN (${residentReviewStatuses}) AND h.new_status IN (${residentReviewStatuses})
          ))
          OR (h.previous_status = h.new_status AND h.actor_user_id = d.resident_user_id)
        )
        ORDER BY h.created_at DESC, h.history_id DESC LIMIT 1)
      UNION ALL
      SELECT 'CLOSED', d.resolved_at, d.dispute_id, 1
      WHERE d.status = 'RESOLVED' AND d.resolved_at IS NOT NULL
    ) public_events
    ORDER BY event_at DESC, priority DESC, event_id DESC LIMIT 1
  ) resident_update ON TRUE`;

const issueHasHandler = (condition = '') => `EXISTS (SELECT 1 FROM dispute_collaborators handler
  JOIN users hu ON hu.user_id = handler.user_id WHERE handler.dispute_id = d.dispute_id
    ${condition} AND handler.joined_at IS NOT NULL AND handler.ended_at IS NULL
    AND hu.status = 'ACTIVE' AND hu.role IN ('ADMIN', 'GUARD'))`;

export const issueHandledBy = viewer => issueHasHandler(`AND handler.user_id = ${viewer}`);
export const issueUnassigned = `NOT ${issueHasHandler()}`;

const issueMentions = viewer => `FROM dispute_message_mentions mm
    JOIN dispute_messages dm ON dm.message_id = mm.message_id
    WHERE dm.dispute_id = d.dispute_id AND dm.is_internal AND mm.user_id = ${viewer}`;

export const issueUnreadMentionsViewer = viewer => `EXISTS (SELECT 1 ${issueMentions(viewer)} AND mm.read_at IS NULL)`;

export const issueMessagesSelect = viewer => `
  (SELECT jsonb_build_object(
    'staff', COUNT(*) FILTER (WHERE dm.is_internal),
    'resident', COUNT(*) FILTER (WHERE NOT dm.is_internal),
    'resident_unread', COUNT(*) FILTER (WHERE NOT dm.is_internal
      AND dm.sender_user_id = d.resident_user_id
      AND NOT EXISTS (SELECT 1 FROM dispute_message_reads reads
        WHERE reads.message_id = dm.message_id AND reads.user_id = ${viewer})))
    FROM dispute_messages dm WHERE dm.dispute_id = d.dispute_id) AS message_counts,
  (SELECT COUNT(*)::integer ${issueMentions(viewer)}) AS staff_mention_count,
  (SELECT COUNT(*)::integer ${issueMentions(viewer)} AND mm.read_at IS NULL) AS unread_staff_mention_count,
  COALESCE((SELECT dm.sender_user_id = d.resident_user_id FROM dispute_messages dm
    WHERE dm.dispute_id = d.dispute_id AND NOT dm.is_internal
    ORDER BY dm.created_at DESC, dm.message_id DESC LIMIT 1), FALSE) AS resident_awaiting_reply`;
