export function emptyIssueDraft(staff = false) {
  return { issueType: '', parcel: null, parcelSearch: '', linkParcel: false, trackingNumber: '', courierName: '', courierId: '', otherCourierName: '', deliveryDate: '', summary: '', description: '', evidence: [], ...(staff ? { reportingResident: null } : {}) };
}

export function issueDraftPayload(values) {
  return {
    ...(Object.hasOwn(values, 'reportingResident') ? { residentUserId: values.reportingResident?.user_id || null } : {}),
    issueType: values.issueType,
    parcelId: values.parcel?.parcel_id || null,
    parcelSearch: values.parcelSearch || '',
    linkParcel: values.linkParcel,
    trackingNumber: values.trackingNumber,
    courierName: values.courierName,
    courierId: values.courierId || '',
    otherCourierName: values.otherCourierName || '',
    deliveryDate: values.deliveryDate,
    summary: values.summary || '',
    description: values.description
  };
}

export function issueDraftSignature(values) {
  return JSON.stringify({ ...issueDraftPayload(values), evidence: values.evidence.map(file => [file.name, file.size, file.type, file.lastModified]) });
}

export function hasIssueDraftProgress(values) {
  return Boolean(values.reportingResident || values.issueType || values.parcel || values.parcelSearch || values.linkParcel || values.trackingNumber || values.courierName || values.courierId || values.otherCourierName || values.deliveryDate || values.summary || values.description || values.evidence.length);
}
