import { formatParcelTableDateTime } from './parcelTableDateTime.js';

export function traceTime(value) {
  return formatParcelTableDateTime(value, { fallback: 'Not recorded' });
}
export function traceDay(value) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}
