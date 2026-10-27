import { landingPathForRole } from './roleLanding.js';

export const ACTIVE_SESSIONS_PATH = '/dashboard?account_settings=security&active_sessions=1';

export function signInDestination(role, search = '') {
  const landing = landingPathForRole(role);
  return new URLSearchParams(search).get('next') === 'active-sessions'
    ? `${landing}?account_settings=security&active_sessions=1` : landing;
}
