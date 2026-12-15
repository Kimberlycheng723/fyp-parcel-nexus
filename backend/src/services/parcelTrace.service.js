import path from 'node:path';
import { pool } from '../db/pool.js';
import { COLLECTION_PHOTO_DIR } from './collectionVerification.service.js';
import { recordAuditLog } from './audit.service.js';
import { traceDates, traceError, traceId, traceTracking } from '../utils/parcelTrace.js';

const PARCEL_SELECT = `p.parcel_id, p.tracking_number, p.status, p.created_at, p.collected_at,
  (p.status IN ('PENDING', 'PENDING_COLLECTION') AND p.collection_deadline < NOW()) AS is_overdue,
  p.resident_user_id, (SELECT email FROM users WHERE user_id = p.resident_user_id) AS resident_email,
  p.deleted_at, p.parcel_room_id, r.name AS parcel_room_name, c.courier_name, u.full_unit_code AS unit_reference,
  (p.parcel_photo_url IS NOT NULL) AS registration_photo_present`;
const PARCEL_FROM = `FROM parcels p JOIN units u ON u.unit_id=p.unit_id
  JOIN courier_companies c ON c.courier_id=p.courier_id LEFT JOIN parcel_rooms r ON r.id=p.parcel_room_id`;

export function authorizeTrace(requester) {
  if (!['ADMIN', 'GUARD'].includes(requester?.role)) traceError(403, 'Parcel Trace is available only to Admin and Guard.');
}
async function target(client, parcelId, disputeId) {
  traceId(parcelId);
  const parcel = (await client.query(`SELECT ${PARCEL_SELECT} ${PARCEL_FROM} WHERE p.parcel_id=$1`, [parcelId])).rows[0];
  if (!parcel) traceError(404, 'Parcel not found.');
  let dispute = null;
  if (disputeId) {
    traceId(disputeId);
    dispute = (await client.query(`SELECT dispute_id, dispute_reference, status, issue_type FROM disputes
      WHERE dispute_id=$1 AND parcel_id=$2 AND deleted_at IS NULL`, [disputeId, parcelId])).rows[0];
    if (!dispute) traceError(404, 'The issue is unavailable or is not linked to this parcel.');
  }
  return { parcel, dispute };
}
// Candidates are metadata, never a physical-collection finding or image similarity result.
function candidateSql() {
  return `SELECT pc.collection_id, pc.collection_status, pc.created_at, pc.collected_at,
    s.session_id, s.status AS verification_status, COALESCE(s.unit_reference, u.full_unit_code) AS unit_reference,
    (SELECT COUNT(*)::int FROM parcel_collection_items ci WHERE ci.collection_id=pc.collection_id) AS parcel_count,
    EXISTS(SELECT 1 FROM parcel_collection_items ci WHERE ci.collection_id=pc.collection_id AND ci.parcel_id=$1) AS target_in_collection,
    EXISTS(SELECT 1 FROM collection_barcode_attempts a JOIN collection_verification_evidence e ON e.evidence_id=a.evidence_id
      WHERE e.session_id=s.session_id AND LOWER(a.scanned_tracking_number)=LOWER($2)) AS matching_attempt,
    (SELECT COUNT(*)::int FROM collection_verification_evidence e WHERE e.session_id=s.session_id) AS evidence_count,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('evidence_id', e.evidence_id, 'parcel_id', e.parcel_id,
      'tracking_number', e.registered_tracking_number, 'courier_name', e.courier_name,
      'parcel_room_name', e.parcel_room_name, 'barcode_status', e.barcode_status,
      'matching_tracking_attempt', EXISTS(SELECT 1 FROM collection_barcode_attempts a
        WHERE a.evidence_id=e.evidence_id AND LOWER(a.scanned_tracking_number)=LOWER($2)),
      'photo_present', e.photo_filename IS NOT NULL, 'photo_uploaded_at', e.photo_uploaded_at) ORDER BY e.parcel_id)
      FROM (SELECT * FROM collection_verification_evidence preview WHERE preview.session_id=s.session_id ORDER BY preview.parcel_id LIMIT 3) e), '[]'::jsonb) AS evidence
    FROM parcel_collections pc LEFT JOIN collection_verification_sessions s ON s.collection_id=pc.collection_id
    JOIN users resident ON resident.user_id=pc.resident_id LEFT JOIN units u ON u.unit_id=resident.unit_id
    WHERE pc.created_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      AND pc.created_at < (($4::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      AND ($5::text IS NULL OR pc.collection_status=$5)
      AND ($6::text IS NULL OR COALESCE(s.unit_reference, u.full_unit_code)=$6)
      AND ($7::text IS NULL OR EXISTS(SELECT 1 FROM parcel_collection_items ci JOIN parcels ip ON ip.parcel_id=ci.parcel_id
        WHERE ci.collection_id=pc.collection_id AND LOWER(ip.tracking_number)=LOWER($7))
        OR EXISTS(SELECT 1 FROM collection_verification_evidence e WHERE e.session_id=s.session_id
          AND LOWER(e.registered_tracking_number)=LOWER($7))
        OR EXISTS(SELECT 1 FROM collection_barcode_attempts a JOIN collection_verification_evidence e ON e.evidence_id=a.evidence_id
          WHERE e.session_id=s.session_id AND LOWER(a.scanned_tracking_number)=LOWER($7)))`;
}
function candidateParams(parcel, query) {
  const dates = traceDates(query, parcel.created_at);
  if (query.status && !['ACTIVE', 'VERIFYING', 'USED', 'EXPIRED', 'CANCELLED'].includes(query.status)) traceError(400, 'Invalid collection status.');
  if (query.unit !== undefined && (typeof query.unit !== 'string' || query.unit.length > 120 || /[\x00-\x1f\x7f]/.test(query.unit))) traceError(400, 'Invalid unit filter.');
  return { dates, params: [parcel.parcel_id, parcel.tracking_number, dates.from, dates.to,
    query.status || null, query.unit?.trim() || null, query.tracking_number ? traceTracking(query.tracking_number) : null] };
}
function registrationCandidatesSql() {
  return `SELECT ${PARCEL_SELECT}, p.parcel_photo_url ${PARCEL_FROM}
    WHERE p.parcel_id <> $1 AND p.parcel_photo_url IS NOT NULL
      AND p.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      AND p.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      AND ($4::text IS NULL OR u.full_unit_code=$4)`;
}
function registrationCandidateParams(parcel, query) {
  const { dates } = candidateParams(parcel, query);
  return { dates, params: [parcel.parcel_id, dates.from, dates.to, query.unit?.trim() || null] };
}
function registrationFile(photoPath) {
  // Only generated local assets are eligible; never fetch submitted URLs.
  const match = /^\/uploads\/parcels\/(\d+-[0-9a-f-]{36}\.(?:jpg|jpeg|png|webp))$/i.exec(photoPath || '');
  if (!match) traceError(404, 'Registration photo unavailable.');
  const ext = path.extname(match[1]).toLowerCase();
  return { root: path.resolve('uploads/parcels'), filename: match[1], mime: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg' };
}
export async function traceRegistrationCandidatePhoto(requester, parcelId, candidateId, query) {
  authorizeTrace(requester); traceId(candidateId);
  const { parcel } = await target(pool, parcelId, query.dispute_id);
  const { params } = registrationCandidateParams(parcel, query);
  const row = (await pool.query(`SELECT parcel_photo_url FROM (${registrationCandidatesSql()}) candidate WHERE parcel_id=$5`, [...params, candidateId])).rows[0];
  if (!row) traceError(404, 'Registration photo is outside this investigation window.');
  return registrationFile(row.parcel_photo_url);
}
async function eligibleEvidence(client, parcel, evidenceId, query) {
  traceId(evidenceId);
  const { params } = candidateParams(parcel, query);
  const candidate = (await client.query(`SELECT candidate.collection_id FROM (${candidateSql()}) candidate
    JOIN collection_verification_evidence chosen ON chosen.session_id=candidate.session_id
    WHERE chosen.evidence_id=$8`, [...params, evidenceId])).rows[0];
  if (!candidate) traceError(404, 'Evidence is not available within this investigation window.');
  return (await client.query(`SELECT photo_filename, photo_mime_type FROM collection_verification_evidence WHERE evidence_id=$1`, [evidenceId])).rows[0];
}
export async function tracePhoto(requester, parcelId, evidenceId, query) {
  authorizeTrace(requester);
  const { parcel } = await target(pool, parcelId, query.dispute_id);
  if (evidenceId) {
    const row = await eligibleEvidence(pool, parcel, evidenceId, query);
    if (!row.photo_filename || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(row.photo_filename)
      || !['image/jpeg', 'image/png', 'image/webp'].includes(row.photo_mime_type)) traceError(404, 'Collection photo unavailable.');
    return { root: COLLECTION_PHOTO_DIR, filename: row.photo_filename, mime: row.photo_mime_type };
  }
  const row = (await pool.query('SELECT parcel_photo_url FROM parcels WHERE parcel_id=$1', [parcelId])).rows[0];
  return registrationFile(row.parcel_photo_url);
}
async function investigation(client, id) {
  traceId(id);
  const row = (await client.query('SELECT * FROM parcel_investigations WHERE investigation_id=$1 FOR UPDATE', [id])).rows[0];
  if (!row) traceError(404, 'Investigation not found.');
  return row;
}
async function audit(client, requester, action, record, extra = {}) {
  await recordAuditLog({ client, actor: requester, action, entityType: 'INVESTIGATION', entityId: record.investigation_id,
    entityReference: record.investigation_id, description: `${action} for parcel investigation.`,
    metadata: { parcel_id: record.parcel_id, dispute_id: record.dispute_id, ...extra } });
}
