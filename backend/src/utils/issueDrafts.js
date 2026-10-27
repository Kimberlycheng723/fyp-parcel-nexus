import { ISSUE_TYPES } from './issueReporting.js';

export const isDraftUuid = value => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export function parseDraftVersion(value) {
  if (typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 && value < 2147483647 ? value : null;
}

function parseJson(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return undefined; }
}

export function validateDraftPayload(input, { staff = false } = {}) {
  const payload = parseJson(input);
  const defaults = { issueType: '', parcelId: null, linkParcel: false, parcelSearch: '', trackingNumber: '', courierName: '', courierId: '', otherCourierName: '', deliveryDate: '', summary: '', description: '' };
  if (staff) defaults.residentUserId = null;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || Object.keys(payload).some(key => !Object.hasOwn(defaults, key))) return { error: 'INVALID_DRAFT_PAYLOAD' };
  const value = { ...defaults, ...payload };
  if (staff && value.residentUserId !== null && !isDraftUuid(value.residentUserId)) return { error: 'INVALID_DRAFT_PAYLOAD' };
  if (typeof value.issueType !== 'string' || (value.issueType !== '' && !ISSUE_TYPES.includes(value.issueType))
    || typeof value.linkParcel !== 'boolean'
    || (value.parcelId !== null && !isDraftUuid(value.parcelId))) return { error: 'INVALID_DRAFT_PAYLOAD' };
  if (typeof value.courierId !== 'string' || (value.courierId !== '' && value.courierId !== 'OTHER' && !isDraftUuid(value.courierId))) return { error: 'INVALID_DRAFT_PAYLOAD' };
  for (const field of ['parcelSearch', 'trackingNumber', 'courierName', 'otherCourierName', 'summary', 'description']) {
    if (typeof value[field] !== 'string' || value[field].length > (field === 'description' ? 4000 : field === 'summary' ? 60 : 120)
      || (field === 'description' ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(value[field])) {
      return { error: 'INVALID_DRAFT_PAYLOAD' };
    }
  }
  const day = value.deliveryDate;
  if (typeof day !== 'string' || (day !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(day)
    || Number(day.slice(0, 4)) < 1 || Number.isNaN(Date.parse(`${day}T00:00:00Z`))
    || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day))) return { error: 'INVALID_DRAFT_PAYLOAD' };
  return { value };
}

export function validateDraftEvidenceIds(input) {
  const value = parseJson(input);
  if (!Array.isArray(value) || value.length > 3 || value.some(id => !isDraftUuid(id))
    || new Set(value.map(id => id.toLowerCase())).size !== value.length) return { error: 'INVALID_EVIDENCE_SELECTION' };
  return { value: value.map(id => id.toLowerCase()) };
}
