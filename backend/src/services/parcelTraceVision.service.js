import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { pool } from '../db/pool.js';
import { COLLECTION_PHOTO_DIR } from './collectionVerification.service.js';
import { authorizeTrace, tracePhoto } from './parcelTrace.service.js';
import { malaysiaDay, traceDates, traceError, traceId } from '../utils/parcelTrace.js';
import { rankTraceCandidates, trackingEvidence } from '../utils/parcelTraceRanking.js';
import { requestWhenVisionReady } from '../utils/parcelVisionQueue.js';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_CANDIDATES = 200;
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
    if (!/^[0-9a-f-]{36}\.(jpg|png)$/.test(row.filename) || !MEDIA_TYPES.has(row.mime)) return null;
    return { root: COLLECTION_PHOTO_DIR, filename: row.filename, mime: row.mime };
  }
  const match = /^\/uploads\/parcels\/(\d+-[0-9a-f-]{36}\.(?:jpe?g|png|webp))$/i.exec(row.filename);
  if (!match) return null;
  const ext = path.extname(match[1]).toLowerCase();
  return { root: path.resolve('uploads/parcels'), filename: match[1], mime: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg' };
}

export async function readPhoto(file) {
  if (!file) return null;
  const location = path.join(file.root, file.filename);
  try {
    if ((await stat(location)).size > MAX_PHOTO_BYTES) return null;
    return await readFile(location);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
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

function cosine(left, right) {
  return Math.max(-1, Math.min(1, left.reduce((sum, value, index) => sum + value * right[index], 0)));
}

function publicCrop(crop) {
  if (!crop) return null;
  const { cropped, box, width, height } = crop;
  return { cropped, box, width, height };
}

export async function visionRequest(endpoint, images, signal) {
  const url = process.env.PARCEL_VISION_URL;
  if (!url) traceError(503, 'Photo comparison is not configured on this server.');
  const headers = images.map(image => {
    const size = Buffer.alloc(4); size.writeUInt32BE(image.length); return size;
  });
  let response;
  try {
    const payload = Buffer.concat(images.flatMap((image, index) => [headers[index], image]));
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(90000)]);
    response = await requestWhenVisionReady(requestSignal => fetch(new URL(endpoint, url), {
      method: 'POST', body: payload, signal: requestSignal,
    }), deadline);
    if (response.ok) return await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    traceError(503, 'Photo comparison is temporarily unavailable. Please try again.');
  }
  traceError(503, 'The photo comparison service is unavailable. Please try again.');
}

export async function compareTracePhotos(requester, input, referenceUpload, signal) {
  authorizeTrace(requester);
  const source = input.source;
  const fields = Object.hasOwn(selection, source) ? selection[source] : null;
  if (!fields) traceError(400, 'Choose registration or collection photos.');
  if (Boolean(input.parcel_id) === Boolean(referenceUpload)) traceError(400, 'Choose one reference photo.');
  if (referenceUpload && !MEDIA_TYPES.has(referenceUpload.mimetype)) traceError(400, 'Choose a JPEG, PNG or WebP image.');
  const parcelId = input.parcel_id ? traceId(input.parcel_id) : null;
  const enteredTracking = typeof input.reference_tracking === 'string' ? input.reference_tracking.trim() : '';
  if (enteredTracking.length > 120) traceError(400, 'Tracking number is too long.');
  const dates = traceDates(input, new Date(Date.now() - 29 * 86400000));
  if (dates.to > malaysiaDay(Date.now())) traceError(400, 'End date cannot be in the future.');
  {
    const showDiagnostics = requester.role === 'ADMIN';
    const reference = referenceUpload?.buffer || await readPhoto(await tracePhoto(requester, parcelId, null, {}));
    if (!reference) traceError(400, 'Reference photo is unavailable or exceeds 5 MB.');
    const suffix = referenceUpload ? '?temporary-reference=1' : '';
    const { crops: [referenceCrop], readings: [referenceReading] } =
      await visionRequest(`/identify${suffix}`, [reference], signal);
    if (!referenceCrop) traceError(400, 'The reference must be a readable JPEG, PNG or WebP image.');
    const savedTracking = parcelId
      ? (await pool.query('SELECT tracking_number FROM parcels WHERE parcel_id=$1', [parcelId])).rows[0]?.tracking_number
      : null;
    const readNumber = reading => reading?.barcode?.text || reading?.ocr?.text;
    const referenceTracking = enteredTracking || savedTracking || readNumber(referenceReading);
    let referenceVector;
    const excludeReference = source === 'REGISTRATION' && parcelId;
    const rows = (await pool.query(`${fields.query}
      AND ${fields.date} >= ($1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      AND ${fields.date} < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      ${excludeReference ? 'AND p.parcel_id <> $3' : ''}
      ORDER BY ${fields.date} DESC, ${fields.id} LIMIT ${MAX_CANDIDATES + 1}`,
    excludeReference ? [dates.from, dates.to, parcelId] : [dates.from, dates.to])).rows;
    const candidates = [];
    let checked = 0;
    for (let offset = 0; offset < Math.min(rows.length, MAX_CANDIDATES); offset += 6) {
      signal.throwIfAborted();
      const batch = await Promise.all(rows.slice(offset, Math.min(offset + 6, MAX_CANDIDATES)).map(async row => ({
        row, image: await readPhoto(candidateFile(source, row)),
      })));
      const usable = batch.filter(({ image }) => image?.length);
      if (!usable.length) continue;
      const { crops, readings } = await visionRequest('/identify', usable.map(item => item.image), signal);
      const possible = [];
      usable.forEach((item, index) => {
        if (!crops[index]) return;
        checked++;
        const reading = readings[index];
        const trackingMatch = trackingEvidence(referenceTracking, readNumber(reading));
        const candidate = { ...item, crop: crops[index], reading, trackingMatch };
        if (trackingMatch === 'EXACT') candidates.push({ ...candidate, similarity: null });
        else if (trackingMatch !== 'DIFFERENT') possible.push(candidate);
      });
      if (possible.length) {
        referenceVector ||= (await visionRequest(`/embed${suffix}`, [reference], signal)).vectors[0];
        const { vectors } = await visionRequest('/embed', possible.map(item => item.image), signal);
        possible.forEach(({ image, ...candidate }, index) => {
          if (vectors[index]) candidates.push({ ...candidate, similarity: cosine(referenceVector, vectors[index]) });
        });
      }
    }
    const results = [];
    for (const { row, crop, reading, similarity, trackingMatch } of rankTraceCandidates(candidates)) {
      signal.throwIfAborted();
      const needsDetailMatch = Boolean(referenceTracking) && trackingMatch !== 'EXACT';
      const image = needsDetailMatch ? await readPhoto(candidateFile(source, row)) : null;
      if (needsDetailMatch && !image?.length) continue;
      const details = image ? await visionRequest(`/match${suffix}`, [reference, image], signal) : null;
      const { filename, mime, ...metadata } = row;
      results.push({ ...metadata, source, similarity, details, crop: publicCrop(crop), strongMatch: trackingMatch === 'EXACT',
        ...(showDiagnostics && { cropPreview: { detection: crop?.detection ?? null, ...reading } }) });
    }
    if (referenceTracking) {
      const score = item => item.similarity + (item.details?.inliers >= 8
        ? .15 * Math.min(1, item.details.inliers / 35) * item.details.inliers / item.details.matches : 0);
      results.sort((a, b) => Number(b.strongMatch) - Number(a.strongMatch)
        || (a.strongMatch ? 0 : score(b) - score(a)));
    }
    return { results, referenceTrackingReadable: Boolean(referenceTracking), referenceCrop: publicCrop(referenceCrop),
      ...(showDiagnostics && { referenceCropPreview: { detection: referenceCrop?.detection ?? null, ...referenceReading } }),
      checked, skipped: Math.min(rows.length, MAX_CANDIDATES) - checked,
      limited: rows.length > MAX_CANDIDATES };
  }
}

