import { createHash } from 'node:crypto';
import { pool } from '../db/pool.js';
import { normalizeEmail } from '../utils/userValidation.js';

const POLICIES = {
  login: { email: 10, ip: 100, seconds: 900, action: 'sign-in attempts' },
  'forgot-password': { email: 3, ip: 30, seconds: 900, action: 'password reset requests' }
};

const hash = value => createHash('sha256').update(value).digest('hex');
let nextCleanup = 0;

export function createAuthRateLimiter(kind, db = pool) {
  const policy = POLICIES[kind];
  return async (req, res, next) => {
    // Use Express's connection identity, never an untrusted forwarding header.
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const email = normalizeEmail(req.body?.email);
    const buckets = [[kind + ':ip', hash(ip), policy.ip]];
    if (email && email.length <= 254) buckets.push([kind + ':email', hash(email), policy.email]);

    const { rows } = await db.query(`
      WITH bounds AS (
        SELECT statement_timestamp() AS now_at,
          statement_timestamp() + make_interval(secs => $4::int) AS reset_at
      ), updated AS (
        INSERT INTO auth_rate_limits AS existing (scope, key_hash, request_count, expires_at)
        SELECT bucket.scope, bucket.key_hash, 1, bounds.reset_at
        FROM unnest($1::text[], $2::text[], $3::int[]) AS bucket(scope, key_hash, maximum)
        CROSS JOIN bounds
        ORDER BY bucket.scope, bucket.key_hash
        ON CONFLICT (scope, key_hash) DO UPDATE SET
          request_count = CASE WHEN existing.expires_at <= (SELECT now_at FROM bounds) THEN 1
            ELSE LEAST(existing.request_count + 1, $5::int) END,
          expires_at = CASE WHEN existing.expires_at <= (SELECT now_at FROM bounds)
            THEN EXCLUDED.expires_at ELSE existing.expires_at END
        RETURNING scope, key_hash, request_count, expires_at
      )
      SELECT CEIL(EXTRACT(EPOCH FROM MAX(updated.expires_at) - statement_timestamp()))::int AS retry_after
      FROM updated
      JOIN unnest($1::text[], $2::text[], $3::int[]) AS bucket(scope, key_hash, maximum)
        USING (scope, key_hash)
      WHERE updated.request_count > bucket.maximum
    `, [buckets.map(row => row[0]), buckets.map(row => row[1]), buckets.map(row => row[2]), policy.seconds, policy.ip + 1]);

    if (Date.now() >= nextCleanup) {
      nextCleanup = Date.now() + 15 * 60_000;
      void db.query('DELETE FROM auth_rate_limits WHERE expires_at <= statement_timestamp()')
        .catch(() => console.error('Unable to remove expired authentication rate limits.'));
    }

    const retryAfter = rows[0]?.retry_after;
    if (retryAfter > 0) {
      const minutes = Math.ceil(retryAfter / 60);
      return res.set('Retry-After', String(retryAfter)).status(429).json({
        message: `Too many ${policy.action}. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
      });
    }
    return next();
  };
}
