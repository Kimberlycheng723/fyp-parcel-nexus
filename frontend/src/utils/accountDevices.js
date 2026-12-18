import { formatParcelTableDateTime } from './parcelTableDateTime.js';

// Stored names look like "Safari on iOS 26" or "Samsung Galaxy S23 Ultra · Chrome on Android".
// Shown as "iPhone (iOS 26) · Safari" or "Samsung Galaxy S23 Ultra · Chrome".
export function accountDeviceTitle(session) {
  const match = /^(?:(.+) · )?(Chrome|Safari|Firefox|Edge|Browser) on (\S+)(?: (\d+))?$/.exec(session.device_name || '');
  if (!match) return session.device_name || 'Unknown browser';
  const [, model, browser, os, version] = match;
  const devices = { Windows: 'Windows computer', macOS: 'Mac', iOS: 'iPhone', iPadOS: 'iPad', Android: session.device_type === 'TABLET' ? 'Android tablet' : 'Android phone', Linux: 'Linux computer' };
  const device = model || devices[os] || os;
  return `${version ? `${device} (${os} ${version})` : device} · ${browser}`;
}

export function accountDeviceActivity(session, now = Date.now()) {
  if (session.is_current) return 'Active now';
  const seconds = Math.floor((now - Date.parse(session.last_seen_at)) / 1000);
  if (!Number.isFinite(seconds)) return 'Last activity unavailable';
  if (seconds < 60) return 'Active just now';
  const [value, unit] = seconds < 3600 ? [Math.floor(seconds / 60), 'min'] : seconds < 86400 ? [Math.floor(seconds / 3600), 'hr'] : seconds < 14 * 86400 ? [Math.floor(seconds / 86400), 'day'] : [Math.floor(seconds / (7 * 86400)), 'week'];
  return `Active ${value} ${unit}${value !== 1 && ['day', 'week'].includes(unit) ? 's' : ''} ago`;
}

export function accountDeviceSignIn(session, now = Date.now()) {
  if (!session.created_at || !Number.isFinite(Date.parse(session.created_at))) return 'Sign-in time unavailable';
  const year = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric' });
  const sameYear = year.format(new Date(session.created_at)) === year.format(new Date(now));
  return `Signed in ${new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', ...(sameYear ? {} : { year: 'numeric' }),
  }).format(new Date(session.created_at))} \u00b7 ${formatParcelTableDateTime(session.created_at, { date: false })}`;
}
