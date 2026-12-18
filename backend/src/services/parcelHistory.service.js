import path from 'node:path';
import { pool } from '../db/pool.js';
import { COLLECTION_PHOTO_DIR } from './collectionVerification.service.js';
import { residentAvatarInitial } from '../../shared/residentAvatar.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function authorize(requester, parcelId) {
  if (!['ADMIN', 'GUARD'].includes(requester?.role)) return { error: 'FORBIDDEN' };
  if (!UUID.test(parcelId || '')) return { error: 'PARCEL_NOT_FOUND' };
  const { rows } = await pool.query('SELECT parcel_id FROM parcels WHERE parcel_id=$1 AND deleted_at IS NULL', [parcelId]);
  return rows.length ? null : { error: 'PARCEL_NOT_FOUND' };
}

// Only completed evidence belonging to this exact parcel is a collection photo.
const COLLECTION_PHOTO = `SELECT e.photo_filename, e.photo_mime_type, e.photo_uploaded_at, s.completed_at
  FROM collection_verification_evidence e
  JOIN collection_verification_sessions s ON s.session_id=e.session_id
  JOIN parcel_collections c ON c.collection_id=s.collection_id
  JOIN parcel_collection_items i ON i.collection_id=c.collection_id AND i.parcel_id=e.parcel_id
  JOIN parcels p ON p.parcel_id=e.parcel_id AND p.status='COLLECTED' AND p.collected_at IS NOT NULL
  WHERE e.parcel_id=$1 AND e.included AND e.photo_filename IS NOT NULL
    AND s.status='COMPLETED' AND c.collection_status='USED'
    AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_type='PARCEL' AND a.entity_id=$1
      AND a.action='Parcel Collection Corrected' AND a.metadata->'previous_collection'->>'collection_id'=c.collection_id::text)
  ORDER BY s.completed_at DESC, e.evidence_id DESC LIMIT 1`;

const HISTORY_EVENTS = `WITH relevant_audit AS (
  SELECT a.audit_log_id::text AS event_id, a.created_at,
    CASE WHEN a.action='Parcel Deleted' THEN 'Parcel Removed' ELSE a.action END AS action, a.description,
    a.actor_user_id, a.actor_role, a.metadata->'changes' AS changes,
    a.metadata->>'reason' AS reason, a.metadata->'previous_collection' AS previous_collection,
    a.metadata->'registration_photo' AS registration_photo_snapshot,
    a.metadata->>'room_change_reason' AS room_change_reason
  FROM audit_logs a
  WHERE a.action IN ('Parcel Registered', 'Parcel Collected', 'Parcel Edited',
      'Parcel Overdue', 'Parcel Reminder Sent', 'Parcel Deleted', 'Parcel Collection Corrected')
    AND ((a.entity_type='PARCEL' AND a.entity_id=$1)
    OR (a.entity_type='COLLECTION' AND a.action='Parcel Collected' AND EXISTS (
      SELECT 1 FROM parcel_collection_items i WHERE i.collection_id=a.entity_id AND i.parcel_id=$1)
      AND (a.metadata->>'parcel_id' IS NULL OR a.metadata->>'parcel_id'=$1::text)))
), events AS (
  SELECT * FROM relevant_audit
  UNION ALL SELECT 'registered:'||p.parcel_id, p.created_at, 'Parcel Registered',
    'Parcel registered.', p.registered_by, NULL::text, NULL::jsonb, NULL::text, NULL::jsonb, NULL::jsonb, NULL::text FROM parcels p
    WHERE p.parcel_id=$1 AND NOT EXISTS (SELECT 1 FROM relevant_audit WHERE action='Parcel Registered')
  UNION ALL SELECT 'collected:'||p.parcel_id, p.collected_at, 'Parcel Collected',
    'Parcel collected.', (SELECT c.resident_id FROM parcel_collections c JOIN parcel_collection_items i USING(collection_id)
      WHERE i.parcel_id=p.parcel_id AND c.collection_status='USED' ORDER BY c.collected_at DESC LIMIT 1),
    'RESIDENT', NULL::jsonb, NULL::text, NULL::jsonb, NULL::jsonb, NULL::text FROM parcels p WHERE p.parcel_id=$1 AND p.collected_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM relevant_audit WHERE action='Parcel Collected')
  UNION ALL SELECT 'overdue:'||p.parcel_id, p.collection_deadline, 'Parcel Overdue',
    'Collection deadline passed.', NULL::uuid, 'SYSTEM', NULL::jsonb, NULL::text, NULL::jsonb, NULL::jsonb, NULL::text FROM parcels p
    WHERE p.parcel_id=$1 AND p.collection_deadline >= p.created_at
      AND p.collection_deadline < LEAST(NOW(), COALESCE(p.collected_at, NOW()), COALESCE(p.deleted_at, NOW()))
      AND NOT EXISTS (SELECT 1 FROM relevant_audit WHERE action='Parcel Overdue' AND created_at=p.collection_deadline)
  UNION ALL SELECT 'overdue:'||e.event_id, (e.changes->'collection_deadline'->>'before')::timestamptz, 'Parcel Overdue',
    'Collection deadline passed.', NULL::uuid, 'SYSTEM', NULL::jsonb, NULL::text, NULL::jsonb, NULL::jsonb, NULL::text
    FROM relevant_audit e WHERE (
      (e.action='Parcel Edited' AND e.changes->'status'->>'before'='Overdue')
      OR (e.action='Parcel Collection Corrected'
        AND (e.changes->'collection_deadline'->>'before')::timestamptz < (e.previous_collection->>'collected_at')::timestamptz)
    )
      AND e.changes->'collection_deadline'->>'before' IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM relevant_audit previous WHERE previous.action='Parcel Overdue'
        AND previous.created_at=(e.changes->'collection_deadline'->>'before')::timestamptz)
  UNION ALL SELECT 'reminder:'||n.notification_id, n.created_at, 'Parcel Reminder Sent',
    'Automatic overdue reminder delivered to the in-app inbox.', NULL::uuid, 'SYSTEM', NULL::jsonb, NULL::text, NULL::jsonb, NULL::jsonb, NULL::text
    FROM notifications n WHERE n.related_parcel_id=$1 AND n.type='PARCEL_OVERDUE'
      AND (n.deduplication_key='parcel-overdue:'||$1::text OR n.deduplication_key LIKE 'parcel-overdue:'||$1::text||':%')
)`;

const HISTORY = `${HISTORY_EVENTS}
SELECT e.*, COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''),
  CASE WHEN u.role='RESIDENT' THEN units.full_unit_code END, 'System') AS actor_name,
  COALESCE(e.actor_role, u.role, 'SYSTEM') AS role,
  CASE WHEN u.role='RESIDENT' THEN u.email END AS actor_email,
  CASE WHEN u.role IN ('ADMIN', 'GUARD', 'RESIDENT') AND u.status='ACTIVE' THEN u.profile_photo_updated_at END AS actor_photo_updated_at,
  CASE WHEN e.action='Parcel Registered' THEN COALESCE(e.registration_photo_snapshot,
    (SELECT jsonb_build_object('photo', edit.metadata->'registration_photo'->'before') FROM audit_logs edit
      WHERE edit.entity_type='PARCEL' AND edit.entity_id=$1 AND edit.action='Parcel Edited'
        AND (edit.metadata->'changes' ? 'parcel_photo' OR edit.metadata ? 'registration_photo')
      ORDER BY edit.created_at, edit.audit_log_id LIMIT 1),
    jsonb_build_object('photo', p.parcel_photo_url))
    ELSE e.registration_photo_snapshot END AS registration_photo,
  CASE WHEN e.action='Parcel Collected' AND verifier.user_id IS NOT NULL
    THEN jsonb_build_object('name', NULLIF(CONCAT_WS(' ',verifier.first_name,verifier.last_name),''), 'role',verifier.role)
    ELSE NULL END AS collection_verified_by
FROM events e LEFT JOIN users u ON u.user_id=e.actor_user_id LEFT JOIN units ON units.unit_id=u.unit_id
LEFT JOIN parcels p ON p.parcel_id=$1
LEFT JOIN audit_logs origin ON origin.audit_log_id=CASE
  WHEN e.event_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN e.event_id::uuid ELSE NULL END
LEFT JOIN users verifier ON e.action='Parcel Collected' AND verifier.user_id::text=COALESCE(
  origin.metadata->>'guard_id',
  (SELECT COALESCE(s.guard_id,c.verified_by)::text FROM parcel_collections c
    JOIN parcel_collection_items i ON i.collection_id=c.collection_id
    LEFT JOIN collection_verification_sessions s ON s.collection_id=c.collection_id AND s.status='COMPLETED'
    WHERE i.parcel_id=$1 AND c.collection_status='USED' AND (
      (origin.entity_type='COLLECTION' AND origin.entity_id=c.collection_id)
      OR origin.metadata->>'collection_id'=c.collection_id::text
      OR origin.metadata->>'session_id'=s.session_id::text
      OR ABS(EXTRACT(EPOCH FROM (c.collected_at-e.created_at)))<=60)
    ORDER BY CASE WHEN (origin.entity_type='COLLECTION' AND origin.entity_id=c.collection_id)
      OR origin.metadata->>'collection_id'=c.collection_id::text
      OR origin.metadata->>'session_id'=s.session_id::text THEN 0 ELSE 1 END,
      ABS(EXTRACT(EPOCH FROM (c.collected_at-e.created_at))),c.collection_id LIMIT 1))`;

function registrationPhotoLinks(snapshot, action) {
  if (!snapshot || typeof snapshot !== 'object') return [];
  const slots = action === 'Parcel Registered' ? [['photo', 'View registration photo']]
    : action === 'Parcel Edited' ? [['before', 'View previous photo'], ['after', snapshot.before ? 'View new photo' : 'View photo']] : [];
  return slots.filter(([key]) => /^\/uploads\/parcels\/\d+-[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/i.test(snapshot[key] || ''))
    .map(([key, label]) => ({ label, photo_url: snapshot[key] }));
}

export async function getParcelHistory(requester, parcelId, query = {}) {
  const denied = await authorize(requester, parcelId);
  if (denied) return denied;
  const page = Math.max(1, Math.min(100000, Number.parseInt(query.page, 10) || 1));
  const limit = 15;
  const count = await pool.query(`SELECT COUNT(*) AS total FROM (${HISTORY}) history`, [parcelId]);
  const total = Number(count.rows[0].total);
  const { rows: events } = await pool.query(`${HISTORY} ORDER BY e.created_at DESC, e.event_id DESC LIMIT $2 OFFSET $3`, [parcelId, limit, (page - 1) * limit]);
  const { rows: issues } = await pool.query(`SELECT dispute_id, dispute_reference, issue_type, status FROM disputes
    WHERE parcel_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC, dispute_id`, [parcelId]);
  const photo = (await pool.query(COLLECTION_PHOTO, [parcelId])).rows[0];
  return { events: events.map(event => {
    const previous = event.previous_collection;
    const { registration_photo, registration_photo_snapshot, actor_email, ...record } = event;
    return { ...record, ...(record.role === 'RESIDENT' && { actor_avatar_initial: residentAvatarInitial(actor_email) }),
      registration_photos: registrationPhotoLinks(registration_photo, event.action), previous_collection: previous ? {
      collected_at: previous.collected_at, collected_by: previous.collected_by,
      verified_by_name: previous.verified_by_name, photo_uploaded_at: previous.photo_uploaded_at,
      has_photo: Boolean(previous.photo_filename)
    } : null };
  }), related_issues: issues,
    collection_photo: photo ? { uploaded_at: photo.photo_uploaded_at, collected_at: photo.completed_at } : null,
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) } };
}

export async function getStaffParcelCollectionPhoto(requester, parcelId, historyEventId) {
  const denied = await authorize(requester, parcelId);
  if (denied) return denied;
  if (historyEventId !== undefined && (typeof historyEventId !== 'string' || !UUID.test(historyEventId))) return { error: 'COLLECTION_PHOTO_NOT_FOUND' };
  const photo = historyEventId ? (await pool.query(`SELECT metadata->'previous_collection'->>'photo_filename' AS photo_filename,
      metadata->'previous_collection'->>'photo_mime_type' AS photo_mime_type FROM audit_logs
    WHERE audit_log_id=$2 AND entity_type='PARCEL' AND entity_id=$1 AND action='Parcel Collection Corrected'`,
  [parcelId, historyEventId])).rows[0] : (await pool.query(COLLECTION_PHOTO, [parcelId])).rows[0];
  if (!photo || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(photo.photo_filename)
    || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.photo_mime_type)) return { error: 'COLLECTION_PHOTO_NOT_FOUND' };
  return { filename: photo.photo_filename, mime: photo.photo_mime_type, root: path.resolve(COLLECTION_PHOTO_DIR) };
}

export async function getParcelHistoryResidentPhoto(requester, parcelId, eventId) {
  const denied = await authorize(requester, parcelId);
  if (denied) return denied;
  const missing = { error: 'HISTORY_PROFILE_PHOTO_NOT_FOUND' };
  if (!UUID.test(eventId) && eventId !== `collected:${parcelId}`) return missing;
  const { rows: [photo] } = await pool.query(`${HISTORY_EVENTS}
    SELECT u.profile_photo, u.profile_photo_type
    FROM events e JOIN users u ON u.user_id=e.actor_user_id
    WHERE e.event_id=$2 AND COALESCE(e.actor_role, u.role)='RESIDENT'
      AND u.role='RESIDENT' AND u.status='ACTIVE' AND u.profile_photo IS NOT NULL`, [parcelId, eventId]);
  if (!photo || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.profile_photo_type)) return missing;
  return { content: photo.profile_photo, mime: photo.profile_photo_type };
}
