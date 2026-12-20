import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { pool } from '../db/pool.js';
import { DISPUTE_UPLOAD_DIR } from '../config/paths.js';
import { removeUploadedFiles } from '../middleware/upload.middleware.js';
import { isDraftUuid, parseDraftVersion, validateDraftEvidenceIds, validateDraftPayload } from '../utils/issueDrafts.js';

export async function getActiveResidentUnit(userId, client = pool, { lock = false } = {}) {
  const result = await client.query(`
    SELECT u.user_id, u.unit_id, unit.full_unit_code
    FROM users u INNER JOIN units unit ON unit.unit_id = u.unit_id
    WHERE u.user_id = $1 AND u.role = 'RESIDENT' AND u.status = 'ACTIVE'
    ${lock ? 'FOR SHARE OF u, unit' : ''}
  `, [userId]);
  return result.rows[0] || null;
}

// All draft readers/writers and issue creation use this lock order, including absent rows.
export async function lockResidentIssueDraft(client, userId) {
  const identity = await getActiveResidentUnit(userId, client, { lock: true });
  if (!identity) return null;
  await client.query('SELECT pg_advisory_xact_lock(19002, hashtext($1))', [userId]);
  const result = await client.query('SELECT * FROM issue_drafts WHERE user_id = $1', [userId]);
  return { identity, row: result.rows[0] || { version: 0, payload: null, evidence: [] } };
}

export async function lockStaffIssueDraft(client, userId) {
  const result = await client.query(`SELECT user_id FROM users WHERE user_id = $1
    AND role IN ('ADMIN', 'GUARD') AND status = 'ACTIVE' FOR SHARE`, [userId]);
  if (!result.rows.length) return null;
  await client.query('SELECT pg_advisory_xact_lock(19002, hashtext($1))', [userId]);
  const draft = await client.query('SELECT * FROM issue_drafts WHERE user_id = $1', [userId]);
  return { identity: { staff: true }, row: draft.rows[0] || { version: 0, payload: null, evidence: [] } };
}

export async function clearLockedIssueDraft(client, userId) {
  const result = await client.query(`
    INSERT INTO issue_drafts(user_id, version, payload, evidence) VALUES($1, 1, NULL, '[]'::jsonb)
    ON CONFLICT(user_id) DO UPDATE SET version = issue_drafts.version + 1,
      saved_at = NOW(), payload = NULL, evidence = '[]'::jsonb
    RETURNING version
  `, [userId]);
  return result.rows[0].version;
}

export async function removeDraftEvidence(evidence = []) {
  await removeUploadedFiles(evidence.map(file => ({ path: path.join(DISPUTE_UPLOAD_DIR, path.basename(file.stored_filename)) })));
}

async function getEligibleParcel(client, parcelId, unitId, residentUserId, { lock = false } = {}) {
  if (!parcelId) return null;
  const result = await client.query(`
    SELECT p.parcel_id, p.tracking_number, c.courier_name, p.created_at,
      room.name AS parcel_room_name, p.status
    FROM parcels p INNER JOIN courier_companies c ON c.courier_id = p.courier_id
    LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
    WHERE p.parcel_id = $1 AND p.unit_id = $2 AND p.resident_user_id = $3 AND p.deleted_at IS NULL
      AND p.status IN ('PENDING_COLLECTION', 'COLLECTED')
    ${lock ? 'FOR SHARE OF p' : ''}
  `, [parcelId, unitId, residentUserId]);
  return result.rows[0] || null;
}

async function toDraftResponse(client, row, identity) {
  if (row.payload === null) return { draft: null, version: row.version };
  let reportingResident = null;
  if (identity.staff && row.payload.residentUserId) {
    const result = await client.query(`SELECT u.user_id, u.first_name, u.last_name, u.email, u.role, u.status,
      unit.unit_id, unit.full_unit_code FROM users u INNER JOIN units unit ON unit.unit_id = u.unit_id
      WHERE u.user_id = $1 AND u.role = 'RESIDENT' AND u.status = 'ACTIVE' FOR SHARE OF u, unit`, [row.payload.residentUserId]);
    const resident = result.rows[0];
    if (resident) {
      const { unit_id, full_unit_code, ...account } = resident;
      reportingResident = { ...account, unit: { unit_id, full_unit_code } };
    }
  }
  const parcel = await getEligibleParcel(client, row.payload.parcelId, identity.staff ? reportingResident?.unit.unit_id : identity.unit_id,
    identity.staff ? reportingResident?.user_id : identity.user_id);
  return { version: row.version, draft: {
    version: row.version, saved_at: row.saved_at, payload: row.payload, parcel,
    ...(identity.staff ? { reportingResident } : {}),
    evidence: row.evidence.map(({ evidence_id, original_filename, mime_type, file_size }) => ({
      evidence_id, original_filename, mime_type, file_size
    }))
  } };
}

async function withDraft(requester, operation, staff = false) {
  if (!(staff ? ['ADMIN', 'GUARD'].includes(requester?.role) : requester?.role === 'RESIDENT') || !requester.user_id) return { error: 'FORBIDDEN' };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await (staff ? lockStaffIssueDraft : lockResidentIssueDraft)(client, requester.user_id);
    const result = locked ? await operation(client, locked) : { error: 'FORBIDDEN' };
    await client.query(result.error ? 'ROLLBACK' : 'COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getIssueDraft({ requester, staff = false }) {
  return withDraft(requester, (client, { row, identity }) => toDraftResponse(client, row, identity), staff);
}

export async function saveIssueDraft({ requester, input = {}, files = [], staff = false }) {
  let committed = false;
  let removed = [];
  try {
    const version = parseDraftVersion(input?.version);
    if (version === null) return { error: 'INVALID_DRAFT_VERSION' };
    const payload = validateDraftPayload(input?.payload, { staff });
    if (payload.error) return payload;
    const kept = validateDraftEvidenceIds(input?.kept_evidence_ids);
    if (kept.error) return kept;
    if (!Array.isArray(files) || kept.value.length + files.length > 3) return { error: 'EVIDENCE_LIMIT' };
    const result = await withDraft(requester, async (client, { row, identity }) => {
      if (version !== row.version) return { error: 'DRAFT_VERSION_CONFLICT', version: row.version };
      const existing = new Map(row.evidence.map(file => [file.evidence_id, file]));
      if (kept.value.some(id => !existing.has(id))) return { error: 'INVALID_EVIDENCE_SELECTION' };
      const target = staff && payload.value.residentUserId ? await getActiveResidentUnit(payload.value.residentUserId, client, { lock: true }) : null;
      if (staff && payload.value.residentUserId && !target) return { error: 'REPORT_RESIDENT_NOT_FOUND' };
      if (payload.value.parcelId && !await getEligibleParcel(client, payload.value.parcelId, staff ? target?.unit_id : identity.unit_id,
        staff ? payload.value.residentUserId : requester.user_id, { lock: true })) {
        return { error: 'PARCEL_NOT_FOUND' };
      }
      const evidence = [...kept.value.map(id => existing.get(id)), ...files.map(file => ({
        evidence_id: randomUUID(), stored_filename: file.filename, original_filename: file.originalname,
        mime_type: file.mimetype, file_size: file.size
      }))];
      const saved = await client.query(`
        INSERT INTO issue_drafts(user_id, version, payload, evidence) VALUES($1, 1, $2::jsonb, $3::jsonb)
        ON CONFLICT(user_id) DO UPDATE SET version = issue_drafts.version + 1,
          saved_at = NOW(), payload = EXCLUDED.payload, evidence = EXCLUDED.evidence
        RETURNING *
      `, [requester.user_id, JSON.stringify(payload.value), JSON.stringify(evidence)]);
      removed = row.evidence.filter(file => !kept.value.includes(file.evidence_id));
      return toDraftResponse(client, saved.rows[0], identity);
    }, staff);
    committed = !result.error;
    if (committed) await removeDraftEvidence(removed);
    return result;
  } finally {
    if (!committed) await removeUploadedFiles(Array.isArray(files) ? files : []);
  }
}

export async function discardIssueDraft({ requester, input = {}, staff = false }) {
  const version = parseDraftVersion(input?.version);
  if (version === null) return { error: 'INVALID_DRAFT_VERSION' };
  let removed = [];
  const result = await withDraft(requester, async (client, { row }) => {
    if (version !== row.version) return { error: 'DRAFT_VERSION_CONFLICT', version: row.version };
    const newVersion = await clearLockedIssueDraft(client, requester.user_id);
    removed = row.evidence;
    return { draft: null, version: newVersion };
  }, staff);
  if (!result.error) await removeDraftEvidence(removed);
  return result;
}

export async function getIssueDraftEvidence({ requester, evidenceId, staff = false }) {
  if (!isDraftUuid(evidenceId)) return { error: 'INVALID_EVIDENCE_ID' };
  return withDraft(requester, async (client, { row }) => {
    const evidence = row.evidence.find(file => file.evidence_id === evidenceId.toLowerCase());
    return evidence ? { evidence } : { error: 'EVIDENCE_NOT_FOUND' };
  }, staff);
}
