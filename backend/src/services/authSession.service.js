import { createHash } from 'node:crypto';
import { pool } from '../db/pool.js';

export const accessTokenHash = token => createHash('sha256').update(token).digest('hex');

export function describeDevice(agent = '') {
  const ua = String(agent).slice(0, 1000);
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /iPad/.test(ua) ? 'iPadOS' : /iPhone/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Macintosh|Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null;
  return { name: os ? `${browser} on ${os}` : 'Unknown browser', type: /iPad|Tablet/.test(ua) ? 'TABLET' : /iPhone|Android.*Mobile/.test(ua) ? 'PHONE' : 'COMPUTER' };
}

// The user lock makes first-use registration and account-wide revocation atomic.
export async function authorizeSession(token, payload, agent = '') {
  if (payload.purpose || !payload.sub || !Number.isFinite(payload.exp)) return null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = (await client.query('SELECT session_version FROM users WHERE user_id=$1 FOR SHARE', [payload.sub])).rows[0];
    const existing = (await client.query('SELECT account_version FROM auth_sessions WHERE user_id=$1 AND token_hash=$2 AND revoked_at IS NULL AND expires_at > NOW()', [payload.sub, accessTokenHash(token)])).rows[0];
    if (!user || (user.session_version !== (payload.ver ?? 0) && existing?.account_version !== user.session_version)) { await client.query('ROLLBACK'); return null; }
    const device = describeDevice(agent);
    const result = await client.query(`INSERT INTO auth_sessions(user_id,token_hash,device_name,device_type,created_at,expires_at,account_version)
      VALUES($1,$2,$3,$4,to_timestamp($5),to_timestamp($6),$7)
      ON CONFLICT(token_hash) DO UPDATE SET account_version=EXCLUDED.account_version,
        last_seen_at = CASE WHEN auth_sessions.last_seen_at < NOW()-INTERVAL '1 minute' THEN NOW() ELSE auth_sessions.last_seen_at END
      WHERE auth_sessions.revoked_at IS NULL AND auth_sessions.expires_at > NOW() RETURNING session_id`,
    [payload.sub, accessTokenHash(token), device.name, device.type, payload.iat || Math.floor(Date.now()/1000), payload.exp, user.session_version]);
    await client.query('COMMIT');
    return result.rows[0]?.session_id || null;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function listActiveSessions(userId, currentId) {
  const result = await pool.query(`SELECT session_id,device_name,device_type,created_at,last_seen_at,expires_at
    FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at > NOW()
    ORDER BY (session_id=$2) DESC,last_seen_at DESC,session_id`, [userId, currentId]);
  return result.rows.map(row => ({ ...row, is_current: row.session_id === currentId }));
}

export async function revokeOwnSession(userId, sessionId, { forgetBrowser = false } = {}) {
  if (forgetBrowser) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE', [userId]);
      const revoked = await client.query('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND session_id=$2 AND revoked_at IS NULL RETURNING recognized_browser_id', [userId, sessionId]);
      if (revoked.rows[0]?.recognized_browser_id) await client.query('UPDATE recognized_browsers SET revoked_at=NOW() WHERE user_id=$1 AND recognized_browser_id=$2', [userId, revoked.rows[0].recognized_browser_id]);
      await client.query('COMMIT');
      return revoked.rowCount > 0;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  return (await pool.query('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND session_id=$2 AND revoked_at IS NULL RETURNING session_id', [userId, sessionId])).rowCount > 0;
}

export async function renameOwnSession(userId, sessionId, name) {
  return (await pool.query(`UPDATE auth_sessions SET device_name=$3
    WHERE user_id=$1 AND session_id=$2 AND revoked_at IS NULL AND expires_at>NOW()
    RETURNING session_id,device_name`, [userId, sessionId, name])).rows[0] || null;
}

export async function revokeAllSessions(userId, client = pool) {
  // A single statement holds the user lock until all old sessions are revoked.
  await client.query(`WITH changed AS (UPDATE users SET session_version=session_version+1 WHERE user_id=$1 RETURNING user_id),
    forgotten AS (UPDATE recognized_browsers SET revoked_at=NOW() WHERE user_id IN (SELECT user_id FROM changed))
    UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id IN (SELECT user_id FROM changed) AND revoked_at IS NULL`, [userId]);
}

export async function revokeOtherSessions(userId, currentId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE', [userId]);
    const current = (await client.query('SELECT session_id,recognized_browser_id FROM auth_sessions WHERE user_id=$1 AND session_id=$2 AND revoked_at IS NULL AND expires_at>NOW() FOR UPDATE', [userId, currentId])).rows[0];
    if (!current) { await client.query('ROLLBACK'); return null; }
    const { session_version: version } = (await client.query('UPDATE users SET session_version=session_version+1 WHERE user_id=$1 RETURNING session_version', [userId])).rows[0];
    const revoked = (await client.query('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND session_id<>$2 AND revoked_at IS NULL RETURNING session_id', [userId, currentId])).rows;
    await client.query('UPDATE recognized_browsers SET revoked_at=NOW() WHERE user_id=$1 AND recognized_browser_id IS DISTINCT FROM $2::uuid', [userId, current.recognized_browser_id || null]);
    // Only this already-authenticated session may survive the version change.
    await client.query('UPDATE auth_sessions SET account_version=$3 WHERE user_id=$1 AND session_id=$2', [userId, currentId, version]);
    await client.query('COMMIT');
    return revoked.map(row => row.session_id);
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
