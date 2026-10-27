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

export function disputeStatusLabel(value) {
  return DISPUTE_STATUS_LABELS[value] || value || "Unknown";
}

export function issueHandlers(dispute) {
  const handlers = Array.isArray(dispute?.handlers) ? [...dispute.handlers] : [...new Map([dispute?.assigned_handler, ...(dispute?.collaborators || []).filter(person => person.joined_at)]
    .filter(Boolean).map(person => [person.user_id, person])).values()];
  return handlers.sort((a, b) => Number(b.is_primary || b.user_id === dispute?.primary_handler_user_id)
    - Number(a.is_primary || a.user_id === dispute?.primary_handler_user_id));
}

export function issueInvitations(dispute) {
  return dispute?.status === 'RESOLVED' ? [] : (dispute?.collaborators || []).filter(person => !person.joined_at && !person.ended_at);
}

export function canChangeIssueStatus(dispute, user) {
  return user?.role === 'ADMIN' || (user?.role === 'GUARD' && (dispute?.status === 'OPEN' || isIssueHandler(dispute, user.user_id)));
}

export const ISSUE_WORKFLOW = Object.freeze({
  GUARD: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED'] },
  ADMIN: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED'],
    ESCALATED: ['IN_REVIEW_ADMIN'], IN_REVIEW_ADMIN: ['RESOLVED'] }
});

export function issueStatusOptions(dispute, user) {
  if (!canChangeIssueStatus(dispute, user)) return [];
  return (ISSUE_WORKFLOW[user.role]?.[dispute.status] || []).map(status => ({ status, label:
    status === 'RESOLVED' ? 'Close Issue' : status === 'ESCALATED' ? 'Escalate Issue'
      : status === 'IN_REVIEW_GUARD' ? 'Start review' : 'Start investigation' }));
}

export function isIssueHandler(dispute, userId) {
  return issueHandlers(dispute).some(person => person.user_id === userId);
}

export function issueNotificationPath(notification, isResident = false) {
  const id = notification?.related_dispute_id;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return '/issues';
  return isResident ? `/issues/${id}` : `/issues?dispute_id=${id}`;
}

export const RESIDENT_ISSUE_STATUS_TABS = Object.freeze([
  { key: 'ALL', label: 'All', status: '' },
  { key: 'OPEN', label: 'Submitted', status: 'OPEN' },
  { key: 'IN_REVIEW', label: 'In Review', status: 'IN_REVIEW' },
  { key: 'RESOLVED', label: 'Closed', status: 'RESOLVED' }
]);

export const RESIDENT_ISSUE_SORTS = Object.freeze([
  { value: 'NEWEST', label: 'Newest' },
  { value: 'OLDEST', label: 'Oldest' },
  { value: 'RECENTLY_UPDATED', label: 'Recently Updated' },
  { value: 'OLDEST_UPDATED', label: 'Oldest Updated' }
]);

export function residentIssueStatusLabel(value) {
  if (value === 'OPEN') return 'Submitted';
  if (['IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN'].includes(value)) return 'In Review';
  return disputeStatusLabel(value);
}

export function formatMalaysiaDate(value, options = {}) {
  if (!value) return 'Not recorded';
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...options
  }).format(date);
}
