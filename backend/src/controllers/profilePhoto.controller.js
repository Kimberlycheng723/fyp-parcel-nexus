import multer from 'multer';
import { pool } from '../db/pool.js';
import { getProfileByUserId } from '../services/profile.service.js';
import { emitProfilePhotoChanged } from '../realtime/socket.js';
import { COLLECTION_PHOTO_LIMIT, validateCollectionPhoto } from '../utils/collectionVerification.js';

const INVALID_PHOTO_MESSAGE = 'Choose a valid JPG, JPEG, PNG or WebP photo up to 5 MB.';

function photoChanged(profile) {
  emitProfilePhotoChanged(profile);
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: COLLECTION_PHOTO_LIMIT, files: 1, fields: 0 } }).single('photo');
export function uploadProfilePhoto(req, res, next) {
  upload(req, res, error => error ? res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Choose a photo up to 5 MB.' : INVALID_PHOTO_MESSAGE }) : next());
}
export async function saveProfilePhoto(req, res) {
  // Same checks as collection photos: real JPG, PNG or WebP content, up to 5 MB.
  const photo = await validateCollectionPhoto(req.file);
  if (photo.error) return res.status(400).json({ message: INVALID_PHOTO_MESSAGE });
  await pool.query('UPDATE users SET profile_photo=$2,profile_photo_type=$3,profile_photo_updated_at=clock_timestamp() WHERE user_id=$1', [req.user.user_id, req.file.buffer, photo.mime]);
  const profile = await getProfileByUserId(req.user.user_id);
  photoChanged(profile);
  return res.json({ profile });
}
export async function getStaffProfilePhoto(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.userId)) return res.status(400).json({ message: 'Invalid staff member.' });
  const row = (await pool.query(`SELECT profile_photo, profile_photo_type FROM users
    WHERE user_id=$1 AND role IN ('ADMIN', 'GUARD') AND status='ACTIVE'`, [req.params.userId])).rows[0];
  if (!row?.profile_photo) return res.status(404).json({ message: 'No profile photo.' });
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.type(row.profile_photo_type).send(row.profile_photo);
}
export async function getProfilePhoto(req, res) {
  const row = (await pool.query('SELECT profile_photo,profile_photo_type FROM users WHERE user_id=$1', [req.user.user_id])).rows[0];
  if (!row?.profile_photo) return res.status(404).json({ message: 'No profile photo.' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.type(row.profile_photo_type).send(row.profile_photo);
}
export async function removeProfilePhoto(req, res) {
  await pool.query('UPDATE users SET profile_photo=NULL,profile_photo_type=NULL,profile_photo_updated_at=NULL WHERE user_id=$1', [req.user.user_id]);
  const profile = await getProfileByUserId(req.user.user_id);
  photoChanged(profile);
  return res.json({ profile });
}
