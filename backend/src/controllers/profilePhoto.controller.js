import multer from 'multer';
import { pool } from '../db/pool.js';
import { getProfileByUserId } from '../services/profile.service.js';
import { emitProfilePhotoChanged } from '../realtime/socket.js';

function photoChanged(profile) {
  emitProfilePhotoChanged(profile);
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 } }).single('photo');
export function uploadProfilePhoto(req, res, next) {
  upload(req, res, error => error ? res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Choose a photo smaller than 2 MB.' : 'Upload one JPG or PNG photo.' }) : next());
}
export async function saveProfilePhoto(req, res) {
  const file = req.file, buffer = file?.buffer;
  const png = buffer?.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpg = buffer?.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  if (!buffer || !((file.mimetype === 'image/png' && png) || (file.mimetype === 'image/jpeg' && jpg))) return res.status(400).json({ message: 'Choose a valid JPG or PNG photo.' });
  await pool.query('UPDATE users SET profile_photo=$2,profile_photo_type=$3,profile_photo_updated_at=clock_timestamp() WHERE user_id=$1', [req.user.user_id, buffer, png ? 'image/png' : 'image/jpeg']);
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
