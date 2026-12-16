import { getAccessToken } from './tokenStorage.js';
import { createClientId } from '../utils/clientId.js';

const STATE_KEY = 'parcel_nexus_browser_auth';
const EVENT_KEY = 'parcel_nexus_auth_event';
const CHANNEL_NAME = 'parcel-nexus-auth';
export const AUTH_SYNC_CHECK = 'parcel-nexus-auth-sync-check';
let accountId = null;
let channel = null;
let credentials = null;

function tokenPayload(token) {
  try {
    const value = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(value.padEnd(Math.ceil(value.length / 4) * 4, '=')));
  } catch { return {}; }
}

export function tokenAccountId(token) { return tokenPayload(token).sub || null; }

export function readBrowserAuth() {
  try {
    const value = JSON.parse(localStorage.getItem(STATE_KEY));
    if (typeof value?.revision !== 'string') return null;
    if (value.status === 'signed-out') return value;
    return value.status === 'signed-in' && typeof value.user?.user_id === 'string'
      && typeof value.user?.name === 'string' ? value : null;
  } catch { return null; }
}

export function bindAuthAccount(id) { accountId = id || null; }

export function assertCurrentAuthAccount() {
  if (!accountId) return;
  const shared = readBrowserAuth();
  const tokenId = tokenAccountId(getAccessToken() || '');
  if (shared?.status === 'signed-out' || (shared?.user?.user_id && shared.user.user_id !== accountId)
    || (tokenId && tokenId !== accountId)) {
    window.dispatchEvent(new Event(AUTH_SYNC_CHECK));
    const error = new Error('Your browser account has changed. Choose how to continue.');
    error.code = 'AUTH_ACCOUNT_CHANGED';
    throw error;
  }
}

function post(message) {
  if (channel) channel.postMessage(message);
  else {
    // Storage events are the fallback transport; credentials are never retained in local storage.
    localStorage.setItem(EVENT_KEY, JSON.stringify({ ...message, nonce: createClientId() }));
    localStorage.removeItem(EVENT_KEY);
  }
}

export function publishBrowserAuth(user, token) {
  const snapshot = { revision: createClientId(), status: user ? 'signed-in' : 'signed-out',
    tokenId: tokenPayload(token || '').jti || null,
    user: user ? { user_id: user.user_id, name: [user.first_name, user.last_name].filter(Boolean).join(' ')
      || user.unit_full_code || user.email || 'another account' } : null };
  credentials = token ? { revision: snapshot.revision, token } : null;
  localStorage.setItem(STATE_KEY, JSON.stringify(snapshot));
  post({ snapshot, token: token || null });
}

export function browserAuthToken(snapshot) {
  if (!snapshot || snapshot.status !== 'signed-in') return null;
  if (credentials?.revision === snapshot.revision) return credentials.token;
  const stored = getAccessToken();
  if (tokenAccountId(stored || '') === snapshot.user.user_id
    && (!snapshot.tokenId || tokenPayload(stored).jti === snapshot.tokenId)) return stored;
  return null;
}

export function requestBrowserAuthToken(snapshot) {
  post({ requestRevision: snapshot.revision });
}

export function subscribeBrowserAuth(onChange) {
  try { channel = new BroadcastChannel(CHANNEL_NAME); } catch { channel = null; }
  const receive = message => {
    const shared = readBrowserAuth();
    if (message?.requestRevision && shared?.revision === message.requestRevision) {
      const token = browserAuthToken(shared);
      if (token) post({ snapshot: shared, token });
      return;
    }
    if (message?.snapshot?.revision !== shared?.revision) return;
    if (message.token && tokenAccountId(message.token) === shared?.user?.user_id
      && (!shared.tokenId || tokenPayload(message.token).jti === shared.tokenId)) {
      credentials = { revision: shared.revision, token: message.token };
    }
    onChange(shared);
  };
  const check = () => onChange(readBrowserAuth());
  const storage = event => {
    if (event.key === STATE_KEY || event.key === null) check();
    if (event.key === EVENT_KEY && event.newValue) {
      try { receive(JSON.parse(event.newValue)); } catch { /* Ignore malformed transport messages. */ }
    }
  };
  const visible = () => { if (document.visibilityState === 'visible') check(); };
  if (channel) channel.onmessage = event => receive(event.data);
  window.addEventListener('storage', storage);
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  window.addEventListener(AUTH_SYNC_CHECK, check);
  document.addEventListener('visibilitychange', visible);
  return () => {
    channel?.close(); channel = null;
    window.removeEventListener('storage', storage);
    window.removeEventListener('focus', check);
    window.removeEventListener('pageshow', check);
    window.removeEventListener(AUTH_SYNC_CHECK, check);
    document.removeEventListener('visibilitychange', visible);
  };
}
