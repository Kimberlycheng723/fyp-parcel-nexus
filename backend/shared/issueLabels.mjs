export const DISPUTE_ISSUE_TYPES = Object.freeze([
  { value: 'MISSING_PARCEL', label: 'Missing Parcel', description: "My parcel is registered in the system, but I can't find it in the parcel room.", prompt: 'When did you look for the parcel, and which parcel room did you check?' },
  { value: 'INCORRECT_COLLECTION_STATUS', label: 'Unrecognized Collection', description: 'My parcel is marked as collected, but I haven\u2019t collected it.', prompt: 'When did you notice it was marked as collected? Tell us what happened.' },
  { value: 'INCORRECT_PARCEL_DETAILS', label: 'Wrong Parcel', description: 'A parcel that doesn\u2019t belong to me was assigned to my unit.', prompt: 'What does the parcel label show, and why do you believe it belongs to another unit?' },
  { value: 'PARCEL_NOT_IN_SYSTEM', label: 'Parcel Not In System', description: "My courier says my parcel was delivered, but it doesn't appear in the system.", prompt: 'When and where does the courier say it was delivered? Include any delivery confirmation details you have.' },
  { value: 'OTHER', label: 'Other', description: 'I have another issue that isn\u2019t listed above.', prompt: 'Describe the issue, when it happened, and what you need help with.' }
]);

export const DISPUTE_STATUS_LABELS = Object.freeze({
  OPEN: "New",
  IN_REVIEW_GUARD: "In review",
  ESCALATED: "Escalated",
  IN_REVIEW_ADMIN: "Investigation (admin)",
  RESOLVED: "Closed"
});

export function disputeIssueLabel(value) {
  return DISPUTE_ISSUE_TYPES.find((item) => item.value === value)?.label || value || "Unknown";
}
