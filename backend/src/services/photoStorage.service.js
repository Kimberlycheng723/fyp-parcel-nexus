import { readFile, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../db/pool.js';
import { COLLECTION_PHOTO_DIR, DISPUTE_UPLOAD_DIR, PARCEL_UPLOAD_DIR } from '../config/paths.js';

const categories = new Map([
  [PARCEL_UPLOAD_DIR, 'parcel'],
  [DISPUTE_UPLOAD_DIR, 'issue'],
  [COLLECTION_PHOTO_DIR, 'collection']
]);
const maxBytes = 5 * 1024 * 1024;
export const persistPhotos = process.env.PERSIST_UPLOADED_PHOTOS === 'true';

function photoKey(root, filename) {
  const category = categories.get(root);
  if (!category || !/^(?:\d+-)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpe?g|png|webp)$/i.test(filename || '')) return null;
  return [category, filename];
}

export async function storePhoto(root, filename, content, client = pool) {
  const key = photoKey(root, filename);
  if (!key) throw new Error('Invalid photo storage key.');
  await client.query('INSERT INTO uploaded_photos (category, filename, content) VALUES ($1, $2, $3)', [...key, content]);
}

export async function photoExists(root, filename, client = pool) {
  const key = photoKey(root, filename);
  if (!key) return false;
  if (persistPhotos && (await client.query('SELECT 1 FROM uploaded_photos WHERE category=$1 AND filename=$2', key)).rowCount) return true;
  return stat(path.join(root, filename)).then(file => file.isFile(), error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
}

export async function readStoredPhoto(root, filename, client = pool) {
  const key = photoKey(root, filename);
  if (!key) return null;
  if (persistPhotos) {
    const { rows: [stored] } = await client.query('SELECT content FROM uploaded_photos WHERE category=$1 AND filename=$2', key);
    if (stored) return stored.content;
  }
  const location = path.join(root, filename);
  try {
    const file = await stat(location);
    return file.isFile() && file.size <= maxBytes ? await readFile(location) : null;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function deleteStoredPhoto(root, filename) {
  const key = photoKey(root, filename);
  if (!key) return;
  if (persistPhotos) await pool.query('DELETE FROM uploaded_photos WHERE category=$1 AND filename=$2', key);
  await unlink(path.join(root, filename)).catch(error => { if (error.code !== 'ENOENT') throw error; });
}

export async function sendStoredPhoto(res, root, filename, missingMessage = 'Photo unavailable.') {
  const content = await readStoredPhoto(root, filename);
  if (!content) return res.status(404).json({ message: missingMessage });
  return res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(content);
}
