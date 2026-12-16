import { formatParcelTableDateTime } from './parcelTableDateTime.js';

export function traceQuery(filters = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== '' && value !== null && value !== undefined) query.set(key, String(value));
  return query.toString();
}
export function traceTime(value) {
  return formatParcelTableDateTime(value, { fallback: 'Not recorded' });
}
export function traceDay(value) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}
