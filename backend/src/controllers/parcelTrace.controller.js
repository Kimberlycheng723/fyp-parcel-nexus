import * as trace from '../services/parcelTrace.service.js';
import { storeReference, loadReference, deleteReference } from '../services/parcelTraceReference.service.js';
import { traceVisionPhoto } from '../services/parcelTraceVision.service.js';
import { findSimilarParcelPhotos } from '../services/parcelTraceSimilar.service.js';

export function traceHandler(operation) {
  return async (req, res, next) => {
    try { return await operation(req, res, next); }
    catch (error) {
      if (res.destroyed) return;
      if ([400, 403, 404, 409, 429, 503].includes(error.status)) return res.status(error.status).json({ message: error.message });
      console.error('Parcel Trace operation failed:', error.code || error.name);
      return next(error);
    }
  };
}
function photoHandler(operation) { return traceHandler(async (req, res, next) => {
  const file = await operation(req);
  res.type(file.mime).set({ 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' });
  return res.sendFile(file.filename, { root: file.root, dotfiles: 'deny' }, (error) => {
    if (!error || res.headersSent) return;
    if (error.code === 'ENOENT' || error.status === 404) res.status(404).json({ message: 'Photo unavailable.' });
    else next(error);
  });
}); }
export const photo = photoHandler((req) => trace.tracePhoto(req.user, req.params.parcelId, req.params.evidenceId, req.query));
export const registrationCandidatePhoto = photoHandler((req) => trace.traceRegistrationCandidatePhoto(req.user, req.params.parcelId, req.params.candidateId, req.query));
export const visionPhoto = photoHandler((req) => traceVisionPhoto(req.user, req.params.source, req.params.id));
export const similarSearch = traceHandler(async (req, res) => {
  const input = req.body || {};
  const file = input.reference_id ? loadReference(req.user.user_id, input.reference_id) : req.file;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const streaming = req.get('Accept') === 'application/x-ndjson';
  const write = event => {
    if (controller.signal.aborted) return;
    if (!res.headersSent) res.type('application/x-ndjson').set('Cache-Control', 'private, no-store');
    res.write(JSON.stringify(event) + '\n');
  };
  res.once('close', abort);
  try {
    const result = await findSimilarParcelPhotos(req.user, input, file, controller.signal,
      streaming ? progress => write({ progress }) : undefined);
    if (controller.signal.aborted) return;
    if (!streaming) return res.set('Cache-Control', 'private, no-store').json(result);
    write({ result });
    res.end();
  } catch (error) {
    if (controller.signal.aborted) return;
    if (!res.headersSent) throw error;
    write({ error: error.status ? error.message : 'Could not complete the photo search.' });
    res.end();
  } finally { res.off('close', abort); }
});
export const uploadTraceReference = traceHandler(async (req, res) =>
  res.status(201).json({ id: storeReference(req.user.user_id, req.file) }));
export const downloadTraceReference = traceHandler(async (req, res) => {
  const photo = loadReference(req.user.user_id, req.params.id);
  return res.type(photo.mimetype).set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(photo.buffer);
});
export const removeTraceReference = traceHandler(async (req, res) => {
  deleteReference(req.user.user_id, req.params.id);
  return res.sendStatus(204);
});
