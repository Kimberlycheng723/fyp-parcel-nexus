import { landingPathForRole } from './roleLanding.js';

export const ACTIVE_SESSIONS_PATH = '/dashboard?account_settings=security&active_sessions=1';

export function signInDestination(role, search = '') {
  const landing = landingPathForRole(role);
  const next = new URLSearchParams(search).get('next');
  if (next === 'active-sessions') return `${landing}?account_settings=security&active_sessions=1`;
  if (role === 'RESIDENT' && (/^\/dashboard\?(tab=history|parcel_id=[0-9a-f-]{36})$/i.test(next || '')
    || /^\/issues\/[0-9a-f-]{36}$/i.test(next || ''))) return next;
  if (['ADMIN', 'GUARD'].includes(role) && /^\/issues\?dispute_id=[0-9a-f-]{36}$/i.test(next || '')) return next;
  if (['RESIDENT', 'ADMIN', 'GUARD'].includes(role) && next === '/issues') return next;
  return landing;
}
