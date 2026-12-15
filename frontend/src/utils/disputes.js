import { DISPUTE_STATUS_LABELS, residentIssueStatusLabel } from '../../../backend/shared/issueLabels.mjs';
export { DISPUTE_ISSUE_TYPES, DISPUTE_STATUS_LABELS, disputeIssueLabel, residentIssueStatusLabel } from '../../../backend/shared/issueLabels.mjs';

export function disputeStatusLabel(value) {
  return DISPUTE_STATUS_LABELS[value] || value || "Unknown";
}

export function issueHandlers(dispute) {
  const handlers = Array.isArray(dispute?.handlers) ? [...dispute.handlers] : [...new Map([dispute?.assigned_handler, ...(dispute?.collaborators || []).filter(person => person.joined_at)]
    .filter(Boolean).map(person => [person.user_id, person])).values()];
  return handlers.sort((a, b) => Number(b.is_primary || b.user_id === dispute?.primary_handler_user_id)
    - Number(a.is_primary || a.user_id === dispute?.primary_handler_user_id));
}

export function canChangeIssueStatus(dispute, user) {
  return user?.role === 'ADMIN' || (user?.role === 'GUARD' && (dispute?.status === 'OPEN' || isIssueHandler(dispute, user.user_id)));
}

export const ISSUE_WORKFLOW = Object.freeze({
  GUARD: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED', 'RESOLVED'] },
  ADMIN: { OPEN: ['IN_REVIEW_GUARD'], IN_REVIEW_GUARD: ['ESCALATED'],
    ESCALATED: ['IN_REVIEW_ADMIN'], IN_REVIEW_ADMIN: ['RESOLVED'] }
});

export function issueStatusOptions(dispute, user) {
  if (!canChangeIssueStatus(dispute, user)) return [];
  return (ISSUE_WORKFLOW[user.role]?.[dispute.status] || []).map(status => ({ status, label:
    status === 'RESOLVED' ? 'Close Issue' : status === 'ESCALATED' ? 'Escalate Issue'
      : status === 'IN_REVIEW_GUARD' ? 'Start Review' : 'Start Investigation' }));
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
  { key: 'OPEN', label: residentIssueStatusLabel('OPEN'), status: 'OPEN' },
  { key: 'IN_REVIEW', label: 'In Review', status: 'IN_REVIEW' },
  { key: 'RESOLVED', label: residentIssueStatusLabel('RESOLVED'), status: 'RESOLVED' }
]);

export function formatMalaysiaDate(value, options = {}) {
  if (!value) return 'Not recorded';
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  const { hour12, ...fields } = options;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...fields,
    ...(fields.hour ? { hour: '2-digit', hourCycle: 'h23' } : {})
  });
  if (!fields.hour) return formatter.format(date);
  return formatter.formatToParts(date).map((part, index, parts) =>
    part.type === 'literal' && parts[index + 1]?.type === 'hour' ? ' \u00b7 ' : part.value).join('');
}
