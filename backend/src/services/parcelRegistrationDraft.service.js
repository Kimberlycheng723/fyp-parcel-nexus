import { pool } from '../db/pool.js';
import { parseDraftVersion, validateRegistrationDraft } from '../utils/parcelRegistrationDrafts.js';

export async function lockRegistrationDraft(client, userId) {
  const actor = await client.query("SELECT user_id FROM users WHERE user_id = $1 AND role = 'GUARD' AND status = 'ACTIVE' FOR SHARE", [userId]);
  if (!actor.rowCount) return null;
  await client.query('SELECT pg_advisory_xact_lock(19003, hashtext($1))', [userId]);
  return (await client.query('SELECT * FROM parcel_registration_drafts WHERE user_id = $1', [userId])).rows[0] || { version: 0, payload: null };
}

export async function clearRegistrationDraft(client, userId, receipt = null) {
  return (await client.query(`INSERT INTO parcel_registration_drafts(user_id,version,payload,completed_request) VALUES($1,1,NULL,$2)
    ON CONFLICT(user_id) DO UPDATE SET version=parcel_registration_drafts.version+1,payload=NULL,saved_at=NOW(),completed_request=EXCLUDED.completed_request
    RETURNING version`, [userId, receipt])).rows[0].version;
}

export async function registrationDraft({ requester, action = 'GET', input = {} }) {
  if (requester?.role !== 'GUARD' || !requester.user_id) return { error: 'FORBIDDEN' };
  const version = action === 'GET' ? null : parseDraftVersion(input.version);
  if (action !== 'GET' && version === null) return { error: 'INVALID_DRAFT_VERSION' };
  const validation = action === 'PUT' ? validateRegistrationDraft(input.payload) : null;
  if (validation?.error) return validation;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let row = await lockRegistrationDraft(client, requester.user_id);
    if (!row) { await client.query('ROLLBACK'); return { error: 'FORBIDDEN' }; }
    if (action !== 'GET' && version !== row.version) { await client.query('ROLLBACK'); return { error: 'REGISTRATION_DRAFT_CONFLICT' }; }
    if (action === 'DELETE') row = { version: await clearRegistrationDraft(client, requester.user_id), payload: null };
    if (action === 'PUT') row = (await client.query(`INSERT INTO parcel_registration_drafts(user_id,version,payload) VALUES($1,1,$2::jsonb)
      ON CONFLICT(user_id) DO UPDATE SET version=parcel_registration_drafts.version+1,payload=EXCLUDED.payload,saved_at=NOW(),completed_request=NULL RETURNING *`, [requester.user_id,JSON.stringify(validation.value)])).rows[0];
    let draft = null;
    if (row.payload) {
      const unitIds = [...new Set([row.payload.selectedUnitId, ...row.payload.parcels.map(p=>p.unitId)].filter(Boolean))];
      const units = (await client.query('SELECT unit_id, full_unit_code FROM units WHERE unit_id = ANY($1::uuid[])', [unitIds])).rows;
      const rooms = (await client.query('SELECT id, name, is_active FROM parcel_rooms WHERE id = ANY($1::uuid[])', [[row.payload.selectedRoomId,...row.payload.parcels.map(p=>p.roomId)].filter(Boolean)])).rows;
      draft = { payload: row.payload, saved_at: row.saved_at, units, rooms };
    }
    await client.query('COMMIT');
    return { draft, version: row.version };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
