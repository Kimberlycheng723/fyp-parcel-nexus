import { randomBytes } from 'node:crypto';

export const BROWSER_COOKIE = 'pn_browser';
export const BROWSER_TRUST_SECONDS = 180 * 24 * 60 * 60;
export const ACTIVE_SESSIONS_PATH = '/dashboard?account_settings=security&active_sessions=1';

export function readBrowserToken(cookieHeader = '') {
  const values = String(cookieHeader).split(';').map(value => value.trim()).filter(value => value.startsWith(`${BROWSER_COOKIE}=`));
  if (values.length !== 1) return null;
  const token = values[0].slice(BROWSER_COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export function newBrowserToken() { return randomBytes(32).toString('hex'); }

export function browserCookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api', maxAge: BROWSER_TRUST_SECONDS * 1000 };
}
