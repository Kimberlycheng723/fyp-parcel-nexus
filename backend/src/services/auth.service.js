import { pool } from "../db/pool.js";
import { comparePassword } from "../utils/password.js";
import { signAccessToken } from "../utils/jwt.js";
import { verifyAccessToken } from '../utils/jwt.js';
import { authorizeSession } from './authSession.service.js';
import { recognizeSignIn } from './securityAlert.service.js';

// Match the normal bcrypt work even for unknown accounts or accounts without a password.
const DUMMY_PASSWORD_HASH = '$2b$12$d0YM6dDlcyTjbtbNbEhHBeZr0vq4FbUqtJ4ABsUcB5O8WI5Qb9zcK';

const SAFE_USER_COLUMNS = `
  user_id,
  email,
  first_name,
  last_name,
  phone_number,
  role,
  unit_id,
  status,
  profile_photo_updated_at,
  session_version,
  (SELECT full_unit_code FROM units WHERE units.unit_id = users.unit_id) AS unit_full_code
`;

function toSafeUser(userRow) {
  return {
    user_id: userRow.user_id,
    email: userRow.email,
    role: userRow.role,
    first_name: userRow.first_name,
    last_name: userRow.last_name,
    phone_number: userRow.phone_number,
    unit_id: userRow.unit_id,
    status: userRow.status,
    profile_photo_updated_at: userRow.profile_photo_updated_at,
    unit_full_code: userRow.unit_full_code
  };
}

export async function loginWithEmailAndPassword({ email, password, remember = false, userAgent = '', deviceModel = '', browserToken = null }) {
  const normalizedEmail = email.trim().toLowerCase();
  const result = await pool.query(
    `
      SELECT
        ${SAFE_USER_COLUMNS},
        password_hash
      FROM users
      WHERE LOWER(email) = $1
      LIMIT 1
    `,
    [normalizedEmail]
  );

  const user = result.rows[0];
  const passwordMatches = await comparePassword(password, user?.password_hash || DUMMY_PASSWORD_HASH);
  const failureReason = !user ? 'Email not registered'
    : user.status === 'PENDING_ACTIVATION' ? 'Account not yet activated'
      : user.status === 'DEACTIVATED' ? 'Account deactivated'
        : !user.password_hash || !passwordMatches ? 'Wrong password' : null;
  if (failureReason) return { error: 'INVALID_CREDENTIALS', failureReason, target: user ? toSafeUser(user) : null };

  const safeUser = toSafeUser(user);
  const accessToken = signAccessToken(user, { remember });
  const sessionId = await authorizeSession(accessToken, verifyAccessToken(accessToken), userAgent, deviceModel);
  if (!sessionId) return { error: 'INVALID_CREDENTIALS' };
  const recognizedToken = await recognizeSignIn({ userId: user.user_id, sessionId, browserToken, userAgent, deviceModel });
  if (!recognizedToken) return { error: 'INVALID_CREDENTIALS' };

  return {
    accessToken,
    browserToken: recognizedToken,
    user: safeUser
  };
}

export async function getSafeUserById(userId) {
  const result = await pool.query(
    `
      SELECT ${SAFE_USER_COLUMNS}
      FROM users
      WHERE user_id = $1
      LIMIT 1
    `,
    [userId]
  );

  const user = result.rows[0];

  if (!user) {
    return null;
  }

  return toSafeUser(user);
}
