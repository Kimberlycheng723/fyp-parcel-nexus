import { randomUUID } from 'node:crypto';
import { traceError } from '../utils/parcelTrace.js';

// The browser clears at 30 minutes; allow for its five-minute renewal throttle.
const lifetime = 35 * 60 * 1000;
const maxBytes = 64 * 1024 * 1024;
const photos = new Map();
let bytes = 0;

function remove(id) {
  const photo = photos.get(id);
  if (!photo) return;
  clearTimeout(photo.timer);
  bytes -= photo.buffer.length;
  photos.delete(id);
}

function renew(id, photo) {
  clearTimeout(photo.timer);
  photo.expires = Date.now() + lifetime;
  photo.timer = setTimeout(() => remove(id), lifetime).unref();
}

export function storeReference(owner, file) {
  const data = file?.buffer;
  const jpeg = data?.[0] === 0xff && data?.[1] === 0xd8 && data?.[2] === 0xff;
  const png = data?.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const webp = data?.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  const mime = jpeg ? 'image/jpeg' : png ? 'image/png' : webp ? 'image/webp' : null;
  if (!mime || mime !== file.mimetype) traceError(400, 'Choose a JPEG, PNG or WebP image.');
  if (bytes + data.length > maxBytes) traceError(503, 'Temporary photo storage is full. Try again shortly.');
  const id = randomUUID();
  const photo = { owner, buffer: data, mimetype: mime };
  photos.set(id, photo);
  bytes += data.length;
  renew(id, photo);
  return id;
}

export function loadReference(owner, id) {
  const photo = photos.get(id);
  if (!photo || photo.owner !== owner || photo.expires <= Date.now()) {
    traceError(404, 'This reference photo has expired. Upload it again to start a new search.');
  }
  renew(id, photo);
  return photo;
}

export function deleteReference(owner, id) {
  if (photos.get(id)?.owner === owner) remove(id);
}
