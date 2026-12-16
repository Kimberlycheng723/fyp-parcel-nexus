import { createHash } from 'node:crypto';
import { pool } from '../db/pool.js';
import { authorizeTrace, tracePhoto } from './parcelTrace.service.js';
import { MEDIA_TYPES, candidateFile, readPhoto, registrationRecordsQuery, selection, visionRequest } from './parcelTraceVision.service.js';
import { malaysiaDay, traceDates, traceError, traceId } from '../utils/parcelTrace.js';
import { trackingEvidence } from '../utils/parcelTraceRanking.js';
import { CUTOFF, MAX_RESULTS, VERIFY_TOP, appearance, similarityScore } from '../utils/parcelTraceSimilar.js';

const MAX_CANDIDATES = 200;
const BATCH = 6;
// Stored photos never change under the same filename, so worker answers can be reused between searches.
const vectors = new Map();
const numbers = new Map();
// The two search stages send the same reference, so its reading is kept briefly.
const references = new Map();
const readNumber = reading => reading?.barcode?.text || reading?.ocr?.text || null;
const readings = answer => answer.crops.map((crop, index) => crop ? readNumber(answer.readings[index]) : undefined);
const described = answer => answer.vectors.map(vector => vector ?? undefined);

function remember(cache, key, value) {
  if (cache.size >= 5000) cache.delete(cache.keys().next().value);
  cache.set(key, value);
}

function candidatesOf(source, rows) {
  // One comparison per stored file: several records can point at the same photo.
  const files = new Map();
  for (const row of rows) {
    const file = candidateFile(source, row);
    if (file && !files.has(file.filename)) files.set(file.filename, { row, file, key: `${source}:${file.filename}` });
  }
  return [...files.values()];
}

// Sends each uncached candidate photo to the worker in small batches and stores the answers.
async function fill(cache, candidates, endpoint, pick, signal, size = BATCH, onBatch) {
  const pending = candidates.filter(candidate => !cache.has(candidate.key));
  for (let offset = 0; offset < pending.length; offset += size) {
    signal.throwIfAborted();
    const attempted = pending.slice(offset, offset + size);
    const batch = (await Promise.all(attempted
      .map(async candidate => ({ candidate, image: await readPhoto(candidate.file) }))))
      .filter(({ image }) => image?.length);
    if (batch.length) {
      const answers = pick(await visionRequest(endpoint, batch.map(item => item.image), signal));
      batch.forEach(({ candidate }, index) => {
        if (answers[index] !== undefined) remember(cache, candidate.key, answers[index]);
      });
    }
    onBatch?.(attempted.length);
  }
}

// Reads numbers and descriptors for stored photos ahead of time so searches only do the comparison.
let indexing = false;
export async function indexTracePhotos() {
  if (indexing || !process.env.PARCEL_VISION_URL) return;
  indexing = true;
  try {
    const signal = AbortSignal.timeout(30 * 60000);
    for (const [source, fields] of Object.entries(selection)) {
      const rows = (await pool.query(`${fields.query} ORDER BY ${fields.date} DESC, ${fields.id} LIMIT ${MAX_CANDIDATES}`)).rows;
      const candidates = candidatesOf(source, rows);
      // Small batches leave gaps for a guard's search to use the worker.
      await fill(numbers, candidates, '/identify', readings, signal, 2);
      await fill(vectors, candidates, '/describe', described, signal, 2);
    }
  } catch (error) {
    if (error.status !== 503) console.error('Parcel photo indexing failed; it will retry:', error.code || error.name);
  } finally { indexing = false; }
}

export function startTracePhotoIndexer() {
  if (!process.env.PARCEL_VISION_URL) return;
  void indexTracePhotos();
  setInterval(indexTracePhotos, 30000).unref?.();
}

export async function findSimilarParcelPhotos(requester, input, referenceUpload, signal, onProgress) {
  authorizeTrace(requester);
  const scored = requester.role === 'ADMIN';
  const sources = input.source === 'ALL' ? ['REGISTRATION', 'COLLECTION'] : [input.source];
  const plans = await Promise.all(sources.map(source =>
    prepareSimilarSearch({ ...input, source }, referenceUpload, signal, requester, sources.length > 1 || scored, Boolean(onProgress))));
  const total = plans.reduce((count, plan) => count + (plan.total || 0), 0);
  const counts = plans.map(() => 0);
  const report = (index, checked) => {
    counts[index] = checked;
    onProgress?.({ checked: counts.reduce((sum, count) => sum + count, 0), total });
  };
  report(0, 0);
  const execute = (plan, index) => plan.run ? plan.run(checked => report(index, checked)) : plan;
  const registration = await execute(plans[0], 0);
  if (plans.length === 1) return registration;
  signal.throwIfAborted();
  const collection = await execute(plans[1], 1);
  if (registration.matches) {
    const matches = [...registration.matches, ...collection.matches]
      .sort((a, b) => Date.parse(b.photographed_at) - Date.parse(a.photographed_at)).slice(0, MAX_RESULTS);
    return { ...registration, matches, limited: registration.limited || collection.limited,
      conflicting: (registration.conflicting || 0) + (collection.conflicting || 0) };
  }
  const similar = [...registration.similar, ...collection.similar]
    .sort((a, b) => b.score - a.score || b.appearance - a.appearance).slice(0, MAX_RESULTS)
    .map(result => {
      if (scored) return result;
      const { score, appearance, details, ...match } = result;
      return match;
    });
  return { ...registration, similar, checked: registration.checked + collection.checked, skipped: registration.skipped + collection.skipped };
}

async function prepareSimilarSearch(input, referenceUpload, signal, requester, scored, live) {
  const source = input.source;
  const fields = Object.hasOwn(selection, source) ? selection[source] : null;
  if (!fields) traceError(400, 'Choose registration or collection photos.');
  if (referenceUpload && !MEDIA_TYPES.has(referenceUpload.mimetype)) traceError(400, 'Choose a JPEG, PNG or WebP image.');
  const parcelId = input.parcel_id ? traceId(input.parcel_id) : null;
  const stage = input.stage === 'IMAGE' ? 'IMAGE' : 'TRACKING';
  const status = input.status || 'ALL';
  if (!['ALL', 'UNCOLLECTED', 'COLLECTED'].includes(status)) traceError(400, 'Choose all, uncollected or collected parcels.');
  const roomId = input.parcel_room_id ? traceId(input.parcel_room_id) : null;
  const entered = typeof input.reference_tracking === 'string' ? input.reference_tracking.trim() : '';
  if (entered.length > 120) traceError(400, 'Tracking number is too long.');
  const numberOnly = !parcelId && !referenceUpload && Boolean(entered);
  if (!numberOnly && Boolean(parcelId) === Boolean(referenceUpload)) traceError(400, 'Choose one reference photo.');
  const dates = traceDates(input, new Date(Date.now() - 29 * 86400000));
  if (dates.to > malaysiaDay(Date.now())) traceError(400, 'End date cannot be in the future.');

  const values = [dates.from, dates.to];
  const conditions = [];
  if (source === 'REGISTRATION' && parcelId) conditions.push(`p.parcel_id <> $${values.push(parcelId)}`);
  if (status !== 'ALL') conditions.push(`p.status ${status === 'COLLECTED' ? '=' : '<>'} 'COLLECTED'`);
  if (roomId) conditions.push(`p.parcel_room_id = $${values.push(roomId)}`);
  if (numberOnly) conditions.push(`LOWER(p.tracking_number) = LOWER($${values.push(entered)})`);
  const query = numberOnly && source === 'REGISTRATION' ? registrationRecordsQuery : fields.query;
  const loadRows = async (limit = null) => (await pool.query(`${query}
    AND ${fields.date} >= ($1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
    AND ${fields.date} < (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
    ${conditions.map(condition => `AND ${condition}`).join(' ')}
    ORDER BY ${fields.date} DESC, ${fields.id} LIMIT $${values.length + 1}`, [...values, limit])).rows;
  const publish = (row, extra) => {
    const { filename, mime, ...metadata } = row;
    return { ...metadata, source, ...extra };
  };
  if (numberOnly) {
    const rows = await loadRows(MAX_RESULTS + 1);
    return { stage: 'TRACKING', numberOnly, referenceTracking: { value: entered, method: 'ENTERED' },
      matches: rows.slice(0, MAX_RESULTS).map(row => publish(row, { trackingMatch: true, recordMatch: true, hasPhoto: Boolean(row.filename) })) };
  }

  const rows = await loadRows(live ? null : MAX_CANDIDATES + 1);
  const candidates = candidatesOf(source, live ? rows : rows.slice(0, MAX_CANDIDATES));
  return { total: candidates.length, run };

  async function run(report) {
    signal.throwIfAborted();
    const reference = referenceUpload?.buffer || await readPhoto(await tracePhoto(requester, parcelId, null, {}));
    if (!reference) traceError(400, 'Reference photo is unavailable or exceeds 5 MB.');

    // Tracking number first: typed by staff, then the saved record, then the barcode, then label text.
    const suffix = referenceUpload ? '?temporary-reference=1' : '';
    const digest = createHash('sha256').update(reference).digest('hex');
    if (!references.has(digest)) {
      if (references.size >= 20) references.delete(references.keys().next().value);
      references.set(digest, await visionRequest(`/identify${suffix}`, [reference], signal));
    }
    const identified = references.get(digest);
    if (!identified.crops[0]) traceError(400, 'The reference must be a readable JPEG, PNG or WebP image.');
    const saved = parcelId
      ? (await pool.query('SELECT tracking_number FROM parcels WHERE parcel_id=$1', [parcelId])).rows[0]?.tracking_number
      : null;
    const read = identified.readings[0];
    const photoNumber = read?.barcode?.text ? { value: read.barcode.text, method: 'BARCODE' }
      : read?.ocr?.text ? { value: read.ocr.text, method: 'OCR' } : null;
    const referenceTracking = entered ? { value: entered, method: 'ENTERED' }
      : saved ? { value: saved, method: 'RECORD' } : photoNumber;
    // A saved record number can differ from what is printed on the label, so the number read
    // from the reference photo also counts unless staff typed one in.
    const alsoRead = referenceTracking?.method === 'RECORD' && photoNumber
      && trackingEvidence(saved, photoNumber.value) !== 'EXACT' ? photoNumber : null;
    // Only a number seen on the reference label, or typed by staff, may rule other photos out:
    // a record number that nothing on the label confirms is used to find matches only.
    const confirmed = referenceTracking?.method !== 'RECORD' || Boolean(photoNumber);
    const evidenceFor = number => {
      const found = [referenceTracking, alsoRead].filter(Boolean).map(known => trackingEvidence(known.value, number));
      return found.includes('EXACT') ? 'EXACT' : confirmed && found.includes('DIFFERENT') ? 'DIFFERENT' : null;
    };

    const matched = [];
    let visual = candidates;
    if (referenceTracking) {
      let checked = candidates.filter(candidate => numbers.has(candidate.key)).length;
      if (stage === 'TRACKING') report(checked);
      await fill(numbers, candidates, '/identify', readings, signal, BATCH, count => {
        checked += count;
        if (stage === 'TRACKING') report(checked);
      });
      visual = [];
      for (const candidate of candidates) {
        if (!numbers.has(candidate.key)) continue;
        const evidence = evidenceFor(numbers.get(candidate.key));
        if (evidence === 'EXACT') matched.push(candidate);
        else if (evidence !== 'DIFFERENT') visual.push(candidate);
      }
    }

    const conflicting = referenceTracking
      ? candidates.filter(candidate => numbers.has(candidate.key)).length - matched.length - visual.length : 0;
    if (stage === 'TRACKING') {
      return { stage, referenceTracking, alsoRead, conflicting, limited: !live && rows.length > MAX_CANDIDATES,
        matches: matched.slice(0, MAX_RESULTS).map(({ row }) => publish(row, { trackingMatch: true })) };
    }

    // Image matching is the backup for photos whose number cannot be read.
    let compared = [];
    let processed = candidates.length - visual.length + visual.filter(candidate => vectors.has(candidate.key)).length;
    const reportComparison = () => report(Math.min(processed, Math.max(0, candidates.length - 1)));
    reportComparison();
    if (visual.length) {
      const referenceVectors = (await visionRequest('/describe-reference', [reference], signal)).vectors;
      await fill(vectors, visual, '/describe', described, signal, BATCH, count => {
        processed += count;
        reportComparison();
      });
      compared = visual.filter(candidate => vectors.has(candidate.key))
        .map(candidate => ({ ...candidate, ...appearance(referenceVectors, vectors.get(candidate.key)), details: null }))
        .sort((a, b) => b.cosine - a.cosine);
    }
    // Photos without a readable number always get the detail check, whether or not the number found the parcel.
    const shortlist = compared.slice(0, MAX_RESULTS);
    const verify = (await Promise.all(shortlist.slice(0, VERIFY_TOP)
      .map(async candidate => ({ candidate, image: await readPhoto(candidate.file) })))).filter(({ image }) => image?.length);
    if (verify.length) {
      const turns = verify.map(item => item.candidate.turn).join('');
      const { details } = await visionRequest(`/verify/${turns}`, [reference, ...verify.map(item => item.image)], signal);
      verify.forEach(({ candidate }, index) => { candidate.details = details[index] || null; });
    }
    const similar = shortlist.map(({ row, cosine, details }) => ({ row, cosine, details, score: similarityScore(cosine, details) }))
      .filter(result => result.score >= (Number(process.env.PARCEL_TRACE_POSSIBLE_CUTOFF) || CUTOFF))
      .sort((a, b) => b.score - a.score || b.cosine - a.cosine)
      .map(({ row, cosine, details, score }) => publish(row, { trackingMatch: false,
        // Scores are review aids for admins; guards see the label only.
        ...(scored && { score, appearance: Number(cosine.toFixed(3)), details }) }));
    report(candidates.length);
    return { stage, similar, checked: matched.length + compared.length + conflicting,
      skipped: candidates.length - matched.length - compared.length - conflicting };
  }
}
