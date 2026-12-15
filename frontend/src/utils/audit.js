import { csvExportFilename } from './exportFilenames.js';
import { auditDayKey, auditLabel, malaysiaAuditDate } from '../../../backend/shared/auditPresentation.mjs';
export { auditActionCategory, auditActionGroups, auditActorName, auditDayKey, auditEntityReference, auditLabel, auditSummary, malaysiaAuditDate, malaysiaAuditTime } from '../../../backend/shared/auditPresentation.mjs';

export function auditQuery({ search = "", date = "", from = "", to = "", actions = [], role = "", page, limit } = {}) {
  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (date) params.set("date", date);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  [...new Set(actions)].forEach((action) => params.append("action", action));
  if (role) params.set("role", role);
  if (page !== undefined) params.set("page", String(page));
  if (limit !== undefined) params.set("limit", String(limit));
  return params.toString();
}

export function auditDateRange(preset, custom = {}, now = new Date()) {
  if (preset === 'custom') return { from: custom.from || '', to: custom.to || '' };
  const days = { today: 1, week: 7, month: 30 }[preset] || 30;
  return { from: auditDayKey(new Date(now.getTime() - (days - 1) * 86400000)), to: auditDayKey(now) };
}
export function auditDayHeading(value, now = new Date()) {
  const key = auditDayKey(value);
  const today = auditDayKey(now);
  const yesterday = auditDayKey(new Date(now.getTime() - 86400000));
  const prefix = key === today ? "Today - " : key === yesterday ? "Yesterday - " : "";
  return prefix + malaysiaAuditDate(value, { weekday: "short" });
}

// Display only known business fields, never an unfiltered metadata dump.


export function auditExportFilename(disposition) {
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition.match(/filename="([^"]+)"|filename=([^;]+)/i);
  let filename = plain?.[1] || plain?.[2] || csvExportFilename('Audit Log');
  if (encoded) {
    try { filename = decodeURIComponent(encoded); } catch { /* Use the plain filename if malformed. */ }
  }
  return filename.trim().split(/[\\/]/).pop().replace(/[\x00-\x1f]/g, "") || csvExportFilename('Audit Log');
}
