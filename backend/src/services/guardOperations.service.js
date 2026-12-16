import { pool } from '../db/pool.js';
import { dashboardDateRange, malaysiaDate } from '../utils/adminOperations.js';
import { validateGuardOperationsFilters } from '../utils/guardOperations.js';
import { issueCollaboratorsSelect, issueMessagesSelect, issueHandledBy, issueLatestActivityTime } from '../utils/issueCardSql.js';

const LIMIT = 5;
const parcelRoomMatches = parameter => `(${parameter}::text IS NULL
  OR (${parameter} = 'unassigned' AND p.parcel_room_id IS NULL) OR p.parcel_room_id::text = ${parameter})`;
const issueRoomMatches = parameter => `(${parameter}::text IS NULL OR EXISTS (
  SELECT 1 FROM parcels p WHERE p.parcel_id = d.parcel_id AND p.deleted_at IS NULL AND ${parcelRoomMatches(parameter)}
))`;

export async function getGuardOperations({ requester, filters = {} }) {
  if (requester?.role !== 'GUARD') return { error: 'GUARD_FORBIDDEN' };
  const validation = validateGuardOperationsFilters(filters);
  if (validation.error) return validation;
  const config = validation.value, client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const asOf = (await client.query('SELECT NOW() AS as_of')).rows[0].as_of;
    const day = malaysiaDate(new Date(asOf)), today = dashboardDateRange(day, day);
    const rooms = (await client.query('SELECT id, name, is_active FROM parcel_rooms ORDER BY LOWER(name), id')).rows;
    if (config.summary_room_id && config.summary_room_id !== 'unassigned' && !rooms.some(room => room.id === config.summary_room_id)) {
      await client.query('ROLLBACK');
      return { error: 'ROOM_NOT_FOUND' };
    }
    const summary = (await client.query(`SELECT
      COUNT(*) FILTER (WHERE p.created_at >= $1 AND p.created_at < $2)::int AS received_today,
      COUNT(*) FILTER (WHERE p.status = 'COLLECTED' AND p.collected_at >= $1 AND p.collected_at < $2)::int AS collected_today,
      COUNT(*) FILTER (WHERE p.status IN ('PENDING', 'PENDING_COLLECTION'))::int AS awaiting_collection,
      COUNT(*) FILTER (WHERE p.status IN ('PENDING', 'PENDING_COLLECTION') AND p.collection_deadline < NOW())::int AS overdue
      FROM parcels p WHERE p.deleted_at IS NULL AND ${parcelRoomMatches('$3')}`,
    [today.start, today.end, config.summary_room_id])).rows[0];
    const counts = (await client.query(`SELECT
      COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open,
      COUNT(*) FILTER (WHERE status <> 'RESOLVED' AND ${issueHandledBy('$1')})::int AS my_review
      FROM disputes d WHERE d.deleted_at IS NULL AND ${issueRoomMatches('$2')}`, [requester.user_id, config.summary_room_id])).rows[0];
    const queue = (await client.query(`WITH actionable AS (
      SELECT d.dispute_id, d.dispute_reference, d.issue_type, d.summary, d.status, d.created_at,
        ${issueCollaboratorsSelect},
        ${issueMessagesSelect('$1::uuid')},
        COALESCE((SELECT MAX(h.created_at) FROM dispute_status_history h
          WHERE h.dispute_id = d.dispute_id AND h.new_status = d.status), d.created_at) AS queue_entered_at,
        ${issueLatestActivityTime} AS latest_activity_at,
        jsonb_build_object('tracking_number', COALESCE(p.tracking_number,d.reported_tracking_number), 'courier_name', COALESCE(c.courier_name,d.reported_courier_name), 'unit_full_code', COALESCE(d.reporter_unit_reference,u.full_unit_code), 'parcel_room_name', room.name) AS parcel,
        CASE WHEN d.status = 'IN_REVIEW_GUARD' AND assigned.user_id IS NOT NULL THEN
          jsonb_build_object('user_id', assigned.user_id, 'name', NULLIF(BTRIM(CONCAT_WS(' ', assigned.first_name, assigned.last_name)), ''), 'role', assigned.role)
          ELSE NULL END AS assigned_handler,
        (SELECT COUNT(*)::int FROM dispute_evidence de WHERE de.dispute_id = d.dispute_id) AS evidence_count
      FROM disputes d LEFT JOIN parcels p ON p.parcel_id = d.parcel_id LEFT JOIN units u ON u.unit_id = p.unit_id
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      LEFT JOIN courier_companies c ON c.courier_id = p.courier_id LEFT JOIN users assigned ON assigned.user_id = d.assigned_staff_user_id
      WHERE d.deleted_at IS NULL AND ${issueRoomMatches('$5')} AND (($2::text = 'OPEN' AND d.status = 'OPEN')
        OR ($2 = 'MY_REVIEW' AND d.status <> 'RESOLVED' AND ${issueHandledBy('$1')}))
    ), totals AS (
      SELECT COUNT(*)::int AS total, LEAST($4::int, GREATEST(1, CEIL(COUNT(*)::numeric / $3)::int)) AS current_page FROM actionable
    ), page AS (
      SELECT * FROM actionable ORDER BY latest_activity_at, created_at, dispute_id
      LIMIT $3 OFFSET ((SELECT current_page FROM totals) - 1) * $3
    ) SELECT total, current_page,
      COALESCE((SELECT jsonb_agg(to_jsonb(page) ORDER BY latest_activity_at, created_at, dispute_id) FROM page), '[]'::jsonb) AS items
      FROM totals`, [requester.user_id, config.priority_filter, LIMIT, config.priority_page, config.summary_room_id])).rows[0];
    await client.query('COMMIT');
    return { as_of: asOf, today: day, rooms, parcel_summary: summary,
      disputes: { ...counts, action_total: counts.open + counts.my_review, action_filter: config.priority_filter, action_items: queue.items.map(item => ({ ...item, handlers: item.collaborators.filter(person => person.joined_at) })),
        action_pagination: { page: queue.current_page, limit: LIMIT, total: queue.total, total_pages: Math.ceil(queue.total / LIMIT) } } };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
