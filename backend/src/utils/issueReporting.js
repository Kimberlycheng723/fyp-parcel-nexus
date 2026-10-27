export const ISSUE_TYPES = Object.freeze([
  'MISSING_PARCEL', 'INCORRECT_COLLECTION_STATUS', 'INCORRECT_PARCEL_DETAILS', 'PARCEL_NOT_IN_SYSTEM', 'OTHER'
]);

const LINK_REQUIRED_TYPES = new Set([
  'MISSING_PARCEL', 'INCORRECT_COLLECTION_STATUS', 'INCORRECT_PARCEL_DETAILS'
]);

export function validateCreateIssue(input = {}) {
  const issueType = typeof input?.issue_type === 'string' ? input.issue_type.trim().toUpperCase() : '';
  if (!ISSUE_TYPES.includes(issueType)) return { error: 'INVALID_ISSUE_TYPE' };

  if (input.parcel_id != null && typeof input.parcel_id !== 'string') return { error: 'INVALID_PARCEL_ID' };
  const parcelId = input.parcel_id?.trim() || null;
  if (issueType === 'PARCEL_NOT_IN_SYSTEM' && parcelId) return { error: 'PARCEL_LINK_NOT_ALLOWED' };
  if (LINK_REQUIRED_TYPES.has(issueType) && !parcelId) return { error: 'PARCEL_ID_REQUIRED' };
  if (parcelId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parcelId)) {
    return { error: 'INVALID_PARCEL_ID' };
  }

  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (!description || description.length > (issueType === 'OTHER' ? 1000 : 4000)) return { error: issueType === 'OTHER' ? 'INVALID_OTHER_DESCRIPTION' : 'INVALID_DESCRIPTION' };
  const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
  if (issueType === 'OTHER' && (!summary || summary.length > 60 || /[\x00-\x1f\x7f]/.test(summary))) return { error: 'INVALID_SUMMARY' };

  // Linked reports use joined parcel data, never client-supplied reported metadata.
  const reported = validateReportedParcel(parcelId || issueType === 'OTHER' ? {} : input);
  if (reported.error) return reported;
  let courierId = null;
  if (issueType === 'PARCEL_NOT_IN_SYSTEM') {
    if (!reported.value.reported_tracking_number) return { error: 'REPORTED_TRACKING_REQUIRED' };
    courierId = typeof input.reported_courier_id === 'string' ? input.reported_courier_id.trim() : '';
    if (courierId !== 'OTHER' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(courierId)) return { error: 'INVALID_REPORTED_COURIER' };
    if (courierId === 'OTHER' && !reported.value.reported_courier_name) return { error: 'REPORTED_COURIER_NAME_REQUIRED' };
    if (!reported.value.reported_delivery_date) return { error: 'DELIVERY_DATE_REQUIRED' };
  }

  return { value: { issue_type: issueType, parcel_id: parcelId, description, summary: issueType === 'OTHER' ? summary : null,
    reported_courier_id: courierId, ...reported.value } };
}

export function validateReportedParcel(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'INVALID_REPORTED_PARCEL' };
  const value = {};
  for (const field of ['reported_tracking_number', 'reported_courier_name']) {
    const text = input[field];
    if (text != null && (typeof text !== 'string' || text.trim().length > 120 || /[\x00-\x1f\x7f]/.test(text))) return { error: 'INVALID_REPORTED_PARCEL' };
    value[field] = text?.trim() || null;
  }
  const day = typeof input.reported_delivery_date === 'string' ? input.reported_delivery_date.trim() : input.reported_delivery_date;
  if (day != null && day !== '' && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number(day.slice(0, 4)) < 1
    || Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day)) return { error: 'INVALID_REPORTED_PARCEL' };
  value.reported_delivery_date = day || null;
  return { value };
}
