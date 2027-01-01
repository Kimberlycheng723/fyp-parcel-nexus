import path from 'node:path';
import { readStoredPhoto } from './photoStorage.service.js';
import { pool } from '../db/pool.js';
import { COLLECTION_PHOTO_DIR, PARCEL_UPLOAD_DIR } from '../config/paths.js';
import { authorizeTrace } from './parcelTrace.service.js';
import { traceError, traceId } from '../utils/parcelTrace.js';
import { requestWhenVisionReady } from '../utils/parcelVisionQueue.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const registrationDetails = `p.tracking_number, u.full_unit_code AS unit_reference, c.courier_name,
  r.name AS parcel_room_name, p.status, p.created_at, p.collected_at,
  (p.status IN ('PENDING', 'PENDING_COLLECTION') AND p.collection_deadline < NOW()) AS is_overdue`;
const registrationJoins = `JOIN units u ON u.unit_id=p.unit_id
  JOIN courier_companies c ON c.courier_id=p.courier_id LEFT JOIN parcel_rooms r ON r.id=p.parcel_room_id`;
export const registrationRecordsQuery = `SELECT p.parcel_id AS id, ${registrationDetails}, p.created_at AS photographed_at,
  p.parcel_photo_url AS filename FROM parcels p ${registrationJoins} WHERE p.deleted_at IS NULL`;
export const selection = {
  REGISTRATION: {
    query: `${registrationRecordsQuery} AND p.parcel_photo_url IS NOT NULL`,
    date: 'p.created_at', id: 'p.parcel_id',
  },
  COLLECTION: {
    query: `SELECT e.evidence_id AS id, p.parcel_id, ${registrationDetails},
      e.photo_uploaded_at AS photographed_at, e.photo_filename AS filename, e.photo_mime_type AS mime
      FROM collection_verification_evidence e JOIN collection_verification_sessions s ON s.session_id=e.session_id
      JOIN parcels p ON p.parcel_id=e.parcel_id ${registrationJoins}
      WHERE e.photo_filename IS NOT NULL AND s.status='COMPLETED'`,
    date: 'e.photo_uploaded_at', id: 'e.evidence_id',
  },
};

export function candidateFile(source, row) {
  if (source === 'COLLECTION') {
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(row.filename) || !MEDIA_TYPES.has(row.mime)) return null;
    return { root: COLLECTION_PHOTO_DIR, filename: row.filename, mime: row.mime };
  }
  const match = /^\/uploads\/parcels\/(\d+-[0-9a-f-]{36}\.(?:jpe?g|png|webp))$/i.exec(row.filename);
  if (!match) return null;
  const ext = path.extname(match[1]).toLowerCase();
  return { root: PARCEL_UPLOAD_DIR, filename: match[1], mime: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg' };
}

export async function readPhoto(file) {
  return file ? readStoredPhoto(file.root, file.filename) : null;
}

export async function traceVisionPhoto(requester, source, id) {
  authorizeTrace(requester);
  traceId(id);
  const fields = Object.hasOwn(selection, source) ? selection[source] : null;
  if (!fields) traceError(400, 'Choose registration or collection photos.');
  const row = (await pool.query(`${fields.query} AND ${fields.id}=$1`, [id])).rows[0];
  const file = row && candidateFile(source, row);
  if (!file) traceError(404, 'Photo unavailable.');
  return file;
}



export async function visionRequest(endpoint, images, signal) {
  const url = process.env.PARCEL_VISION_URL;
  if (!url) traceError(503, 'Photo comparison is not configured on this server.');
  const bridgeToken = process.env.PARCEL_VISION_BRIDGE_TOKEN?.trim();
  if (bridgeToken && !/^https:\/\//i.test(url)) traceError(503, 'Photo comparison requires a secure bridge URL.');
  const headers = images.map(image => {
    const size = Buffer.alloc(4); size.writeUInt32BE(image.length); return size;
  });
  let response;
  try {
    const payload = Buffer.concat(images.flatMap((image, index) => [headers[index], image]));
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)]);
    response = await requestWhenVisionReady(requestSignal => fetch(new URL(endpoint, url), {
      method: 'POST', body: payload, signal: requestSignal,
      ...(bridgeToken ? { headers: { Authorization: `Bearer ${bridgeToken}` }, redirect: 'error' } : {}),
    }), deadline);
    if (response.ok) return await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    traceError(503, 'Photo comparison is temporarily unavailable. Please try again.');
  }
  traceError(503, 'The photo comparison service is unavailable. Please try again.');
}

