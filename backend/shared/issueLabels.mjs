export const DISPUTE_ISSUE_TYPES = Object.freeze([
  { value: 'MISSING_PARCEL', label: 'Missing parcel', description: "My parcel is registered in the system, but I can't find it in the parcel room.", prompt: 'When did you look for the parcel, and which parcel room did you check?' },
  { value: 'INCORRECT_COLLECTION_STATUS', label: 'Unrecognized collection', description: 'My parcel is marked as collected, but I haven\u2019t collected it.', prompt: 'When did you notice it was marked as collected? Tell us what happened.' },
  { value: 'INCORRECT_PARCEL_DETAILS', label: 'Wrong parcel', description: 'A parcel that doesn\u2019t belong to me was assigned to my unit.', prompt: 'What does the parcel label show, and why do you believe it belongs to another unit?' },
  { value: 'PARCEL_NOT_IN_SYSTEM', label: 'Parcel not in system', description: "My courier says my parcel was delivered, but it doesn't appear in the system.", prompt: 'When and where does the courier say it was delivered? Include any delivery confirmation details you have.' },
  { value: 'OTHER', label: 'Other', description: 'I have another issue that isn\u2019t listed above.', prompt: 'Describe the issue, when it happened, and what you need help with.' }
]);

export const DISPUTE_STATUS_LABELS = Object.freeze({
  OPEN: "New",
  IN_REVIEW_GUARD: "In Review",
  ESCALATED: "Escalated",
  IN_REVIEW_ADMIN: "Admin Investigation",
  RESOLVED: "Closed"
});

export const RESIDENT_EDITABLE_ISSUE_TYPES = Object.freeze([
  'MISSING_PARCEL', 'INCORRECT_COLLECTION_STATUS', 'INCORRECT_PARCEL_DETAILS'
]);

export function canChangeResidentIssueCategory(current, next) {
  return current === next || (RESIDENT_EDITABLE_ISSUE_TYPES.includes(current) && RESIDENT_EDITABLE_ISSUE_TYPES.includes(next));
}

export function disputeIssueLabel(value) {
  return DISPUTE_ISSUE_TYPES.find((item) => item.value === value)?.label || value || "Unknown";
}

export function residentIssueStatusLabel(value) {
  if (value === 'OPEN') return 'Submitted';
  if (['IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN'].includes(value)) return 'In Review';
  return DISPUTE_STATUS_LABELS[value] || value || 'Unknown';
}
