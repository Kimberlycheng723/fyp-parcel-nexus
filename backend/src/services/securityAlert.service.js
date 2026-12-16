import { pool } from '../db/pool.js';
import { accessTokenHash, describeDevice } from './authSession.service.js';
import { deliverPersistedNotification, persistNotification } from './notification.service.js';
import { BROWSER_TRUST_SECONDS, newBrowserToken } from '../utils/securityAlerts.js';
import { mytDate, mytTime } from '../utils/notificationCopy.js';

export async function recognizeSignIn({ userId, sessionId, browserToken, userAgent, deviceModel = '' }) {
  const token = browserToken || newBrowserToken();
  const device = describeDevice(userAgent, deviceModel);
  const client = await pool.connect();
  let envelope;
  try {
    await client.query('BEGIN');
    // Serialize recognition with other logins and remote sign-out for this account.
    await client.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE', [userId]);
    const active = await client.query(`SELECT session_id FROM auth_sessions s JOIN users u ON u.user_id=s.user_id
      WHERE s.user_id=$1 AND s.session_id=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW() AND s.account_version=u.session_version`, [userId, sessionId]);
    if (!active.rows.length) { await client.query('ROLLBACK'); return null; }
    const previous = (await client.query(`SELECT recognized_browser_id,trust_version,
      revoked_at IS NULL AND trusted_until>NOW() AS trusted FROM recognized_browsers
      WHERE user_id=$1 AND token_hash=$2 AND browser_key=$3`, [userId, accessTokenHash(token), device.key])).rows[0];
    const history = (await client.query(`SELECT EXISTS(SELECT 1 FROM auth_sessions WHERE user_id=$1 AND session_id<>$2)
      OR EXISTS(SELECT 1 FROM recognized_browsers WHERE user_id=$1)
      OR EXISTS(SELECT 1 FROM push_subscriptions WHERE user_id=$1 AND is_active=TRUE) AS has_previous`, [userId, sessionId])).rows[0];
    const recognized = (await client.query(`INSERT INTO recognized_browsers(user_id,token_hash,browser_key,trusted_until)
      VALUES($1,$2,$3,NOW()+($4*INTERVAL '1 second'))
      ON CONFLICT(user_id,token_hash,browser_key) DO UPDATE SET last_seen_at=NOW(),trusted_until=EXCLUDED.trusted_until,
        trust_version=recognized_browsers.trust_version+CASE WHEN recognized_browsers.revoked_at IS NOT NULL OR recognized_browsers.trusted_until<=NOW() THEN 1 ELSE 0 END,
        revoked_at=NULL RETURNING recognized_browser_id,trust_version,last_seen_at`, [userId, accessTokenHash(token), device.key, BROWSER_TRUST_SECONDS])).rows[0];
    await client.query('UPDATE auth_sessions SET recognized_browser_id=$3 WHERE user_id=$1 AND session_id=$2', [userId, sessionId, recognized.recognized_browser_id]);
    if (!previous?.trusted && history?.has_previous) {
      envelope = await persistNotification({ client, recipientUserId: userId, type: 'NEW_DEVICE_SIGN_IN', title: 'New sign-in to your account',
        message: `There was a new sign-in to your account on ${device.name} on ${mytDate(recognized.last_seen_at)} at ${mytTime(recognized.last_seen_at)} (MYT).`,
        deduplicationKey: `new-device:${recognized.recognized_browser_id}:${recognized.trust_version}` });
      if (envelope) {
        const push = await client.query('SELECT push_subscription_id FROM push_subscriptions WHERE user_id=$1 AND is_active=TRUE', [userId]);
        envelope.deliveryContext = { excludedSessionId: sessionId, pushSubscriptionIds: push.rows.map(row => row.push_subscription_id) };
      }
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  if (envelope) {
    // The alert is saved; slow outbound providers must not block sign-in.
    void deliverPersistedNotification(envelope).catch(error => console.error('Unable to deliver new-device sign-in alert.', error));
  }
  return token;
}
