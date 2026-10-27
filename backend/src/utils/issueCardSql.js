// These fragments use the disputes alias d and a server-owned viewer parameter.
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

export const issueHandledBy = viewer => `EXISTS (SELECT 1 FROM dispute_collaborators handler
  JOIN users hu ON hu.user_id = handler.user_id WHERE handler.dispute_id = d.dispute_id
    AND handler.user_id = ${viewer} AND handler.joined_at IS NOT NULL AND handler.ended_at IS NULL
    AND hu.status = 'ACTIVE' AND hu.role IN ('ADMIN', 'GUARD'))`;

export const issueMessagesSelect = viewer => `
  (SELECT jsonb_build_object(
    'staff', COUNT(*) FILTER (WHERE dm.is_internal),
    'resident', COUNT(*) FILTER (WHERE NOT dm.is_internal),
    'resident_unread', COUNT(*) FILTER (WHERE NOT dm.is_internal
      AND dm.sender_user_id = d.resident_user_id
      AND NOT EXISTS (SELECT 1 FROM dispute_message_reads reads
        WHERE reads.message_id = dm.message_id AND reads.user_id = ${viewer})))
    FROM dispute_messages dm WHERE dm.dispute_id = d.dispute_id) AS message_counts,
  (SELECT COUNT(*)::integer FROM dispute_message_mentions mm
    JOIN dispute_messages dm ON dm.message_id = mm.message_id
    WHERE dm.dispute_id = d.dispute_id AND dm.is_internal AND mm.user_id = ${viewer}) AS staff_mention_count,
  COALESCE((SELECT dm.sender_user_id = d.resident_user_id FROM dispute_messages dm
    WHERE dm.dispute_id = d.dispute_id AND NOT dm.is_internal
    ORDER BY dm.created_at DESC, dm.message_id DESC LIMIT 1), FALSE) AS resident_awaiting_reply`;
