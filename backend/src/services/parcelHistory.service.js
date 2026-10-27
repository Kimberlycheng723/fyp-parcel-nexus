import path from 'node:path';
import { pool } from '../db/pool.js';
import { COLLECTION_PHOTO_DIR } from './collectionVerification.service.js';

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
  WHERE e.parcel_id=$1 AND e.included AND e.photo_filename IS NOT NULL
    AND s.status='COMPLETED' AND c.collection_status='USED'
  ORDER BY s.completed_at DESC, e.evidence_id DESC LIMIT 1`;

const HISTORY = `WITH relevant_audit AS (
  SELECT a.audit_log_id::text AS event_id, a.created_at, a.action, a.description,
    a.actor_user_id, a.actor_role, a.metadata->'changes' AS changes
  FROM audit_logs a WHERE
    (a.entity_type='PARCEL' AND a.entity_id=$1)
    OR (a.entity_type='COLLECTION' AND EXISTS (
      SELECT 1 FROM parcel_collection_items i WHERE i.collection_id=a.entity_id AND i.parcel_id=$1)
      AND (a.metadata->>'parcel_id' IS NULL OR a.metadata->>'parcel_id'=$1::text))
    OR (a.entity_type='DISPUTE' AND EXISTS (
      SELECT 1 FROM disputes d WHERE d.dispute_id=a.entity_id AND d.parcel_id=$1))
    OR (a.entity_type='INVESTIGATION' AND EXISTS (
      SELECT 1 FROM parcel_investigations p WHERE p.investigation_id=a.entity_id AND p.parcel_id=$1))
), events AS (
  SELECT * FROM relevant_audit
  UNION ALL SELECT 'registered:'||p.parcel_id, p.created_at, 'Parcel Registered',
    'Parcel registered.', p.registered_by, NULL::text, NULL::jsonb FROM parcels p
    WHERE p.parcel_id=$1 AND NOT EXISTS (SELECT 1 FROM relevant_audit WHERE action='Parcel Registered')
  UNION ALL SELECT 'collected:'||p.parcel_id, p.collected_at, 'Parcel Collected',
    'Parcel collected.', (SELECT c.resident_id FROM parcel_collections c JOIN parcel_collection_items i USING(collection_id)
      WHERE i.parcel_id=p.parcel_id AND c.collection_status='USED' ORDER BY c.collected_at DESC LIMIT 1),
    'RESIDENT', NULL::jsonb FROM parcels p WHERE p.parcel_id=$1 AND p.collected_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM relevant_audit WHERE action='Parcel Collected')
)
SELECT e.*, COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''),
  CASE WHEN u.role='RESIDENT' THEN units.full_unit_code END, 'System') AS actor_name,
  COALESCE(e.actor_role, u.role, 'SYSTEM') AS role
FROM events e LEFT JOIN users u ON u.user_id=e.actor_user_id LEFT JOIN units ON units.unit_id=u.unit_id`;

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
  return { events, related_issues: issues,
    collection_photo: photo ? { uploaded_at: photo.photo_uploaded_at, collected_at: photo.completed_at } : null,
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) } };
}

export async function getStaffParcelCollectionPhoto(requester, parcelId) {
  const denied = await authorize(requester, parcelId);
  if (denied) return denied;
  const photo = (await pool.query(COLLECTION_PHOTO, [parcelId])).rows[0];
  if (!photo || !/^[0-9a-f-]{36}\.(jpg|png)$/.test(photo.photo_filename)
    || !['image/jpeg', 'image/png'].includes(photo.photo_mime_type)) return { error: 'COLLECTION_PHOTO_NOT_FOUND' };
  return { filename: photo.photo_filename, mime: photo.photo_mime_type, root: path.resolve(COLLECTION_PHOTO_DIR) };
}
