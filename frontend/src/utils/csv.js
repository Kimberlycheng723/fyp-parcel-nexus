import { auditDayKey, malaysiaAuditTime } from '../../../backend/shared/auditPresentation.mjs';

export function csvMalaysiaDateTime(value) {
  if (!value) return '';
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? '' : `${auditDayKey(timestamp)} ${malaysiaAuditTime(timestamp)}`;
}

export function csvCell(value, { quote = false } = {}) {
  let text = String(value ?? '');
  // Keep spreadsheet software from interpreting user-supplied values as formulas.
  if (/^[\t\r\n]|^\s*[=+@-]/.test(text)) text = "'" + text;
  return quote || /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
