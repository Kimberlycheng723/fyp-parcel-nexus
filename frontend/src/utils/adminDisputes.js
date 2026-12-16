import { disputeIssueLabel, disputeStatusLabel } from './disputes.js';

export const ADMIN_DISPUTE_STAGES = Object.freeze([
  { status: 'OPEN', label: disputeStatusLabel('OPEN'), tone: 'open' },
  { status: 'IN_REVIEW_GUARD', label: disputeStatusLabel('IN_REVIEW_GUARD'), tone: 'guard' },
  { status: 'ESCALATED', label: disputeStatusLabel('ESCALATED'), tone: 'escalated' },
  { status: 'IN_REVIEW_ADMIN', label: disputeStatusLabel('IN_REVIEW_ADMIN'), tone: 'admin' },
  { status: 'RESOLVED', label: disputeStatusLabel('RESOLVED'), tone: 'resolved' }
]);

export function handlerInitials(name) {
  return String(name || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

export function adminIssueCardTitle(dispute) {
  return (dispute.issue_type === 'OTHER' && dispute.summary?.trim()) || disputeIssueLabel(dispute.issue_type);
}

const activityCopy = new Map([
  ['Resident updated issue details.', 'Updated the issue details.'],
  ['Resident updated dispute details.', 'Updated the issue details.'],
  ['Started review.', 'Started the review.'],
  ['Guard started review.', 'Started the review.'],
  ['Issue escalated for admin intervention.', 'Escalated the issue to Admin.'],
  ['Guard escalated issue to Admin.', 'Escalated the issue to Admin.'],
  ['Started admin investigation.', 'Started the admin investigation.'],
  ['Admin started investigation.', 'Started the admin investigation.'],
  ['Issue closed after investigation.', 'Closed the issue.'],
  ['Pending invitation converted to a handler assignment under the updated workflow.', 'Added the invited staff member as a handler.'],
  ['Invitation invalidated because the issue was closed.', 'The invitation ended when the issue was closed.']
]);

const legacyStartAssignment = /^(.+) assigned when starting (review|admin investigation)\.$/;

// Notes save the other staff member's name as text; show their current name instead.
function withCurrentNames(note, subjectName, relatedName) {
  if (subjectName && /^Added .+ as a handler\.$/.test(note)) return `Added ${subjectName} as a handler.`;
  if (relatedName && /^Started the review and assigned .+\.$/.test(note)) return `Started the review and assigned ${relatedName}.`;
  const handover = note.match(/^Handed over (the issue|the investigation) to .+ and (?:left the issue|stepped down as a handler)\.$/);
  if (relatedName && handover) return `Handed over ${handover[1]} to ${relatedName} and stepped down as a handler.`;
  return null;
}

export function combineIssueStartHistory(history) {
  const starts = history.filter(event => ['IN_REVIEW_GUARD', 'IN_REVIEW_ADMIN'].includes(event.new_status)
    && event.previous_status && event.previous_status !== event.new_status);
  const paired = new Map();
  const hidden = new Set();
  for (const event of history) {
    const assignment = event.note?.match(legacyStartAssignment);
    const actorId = event.actor?.user_id;
    if (!assignment || event.action !== 'HANDLER_ADDED' || !actorId || !event.subject_user_id || event.reason
      || event.previous_status !== event.new_status) continue;
    const review = assignment[2] === 'review';
    const matches = starts.filter(start => start.actor?.user_id === actorId
      && start.previous_status === event.new_status
      && start.new_status === (review ? 'IN_REVIEW_GUARD' : 'IN_REVIEW_ADMIN')
      // Both legacy writes normally share the transaction timestamp.
      && Math.abs(Date.parse(start.created_at) - Date.parse(event.created_at)) <= 1000);
    if (matches.length !== 1 || paired.has(matches[0])) continue;
    const [start] = matches;
    const note = review && event.subject_user_id !== actorId ? `Started the review and assigned ${event.subject_name || assignment[1]}.` : start.note;
    paired.set(start, { ...start, note });
    hidden.add(event);
  }
  return history.filter(event => !hidden.has(event)).map(event => paired.get(event) || event);
}

export function isResidentReportActivity({ note, actor, previous_status, new_status }) {
  return (actor?.role === 'RESIDENT' && !previous_status && new_status === 'OPEN')
    || ((!actor?.role || ['RESIDENT', 'SYSTEM'].includes(actor.role))
      && ['Reported the issue.', 'Resident reported issue.', 'Resident submitted dispute.', 'Issue reported by resident.'].includes(note));
}

export function issueActivityNote({ note, actor, subject_name: subjectName, related_name: relatedName }) {
  if (!note) return note;
  const named = withCurrentNames(note, subjectName, relatedName);
  if (named) return named;
  if (['Resident reported issue.', 'Resident submitted dispute.', 'Issue reported by resident.'].includes(note)) {
    return actor?.role === 'RESIDENT' ? 'Reported the issue.' : 'The resident reported the issue.';
  }
  if (/^(Admin|Guard) reported issue on behalf of the resident\.$/.test(note)) return 'Reported the issue on behalf of the resident.';
  if (/^Issue closed\.(?=\r?\n|$)/.test(note)) return note.replace(/^Issue closed\./, 'Closed the issue.');
  if (/^.+ assigned themselves to this issue\.$/.test(note)) return 'Joined as a handler.';
  if (/^.+ left this issue\.$/.test(note)) return 'Left the issue.';
  if (/^Handed over (the issue|the investigation) to .+ and left the issue\.$/.test(note)) {
    return note.replace(/and left the issue\.$/, 'and stepped down as a handler.');
  }
  const assignment = note.match(legacyStartAssignment);
  if (assignment) return `Assigned ${subjectName || assignment[1]} when starting the ${assignment[2]}.`;
  const inactive = note.match(/^(.+): (handler removed|invitation invalidated) because the staff account is no longer active\.$/);
  const inactiveName = subjectName || inactive?.[1];
  if (inactive) return inactive[2] === 'handler removed'
    ? `${inactiveName} was removed as a handler because their account is no longer active.`
    : `${inactiveName}'s invitation ended because their account is no longer active.`;
  return activityCopy.get(note) || note;
}

export function issueOpenAge(dispute, now = Date.now(), { includeClosed = false } = {}) {
  const closed = dispute.status === 'RESOLVED';
  if (closed && !includeClosed) return null;
  const reported = Date.parse(dispute.created_at);
  const end = closed ? Date.parse(dispute.resolved_at) : now;
  if (!Number.isFinite(reported) || !Number.isFinite(end) || reported > end) return null;
  const elapsed = end - reported;
  const minutes = Math.floor(elapsed / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const label = days ? `${days} ${days === 1 ? 'day' : 'days'}`
    : hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
      : minutes ? `${minutes} min` : 'less than 1 min';
  return {
    label,
    dateTime: new Date(reported).toISOString(),
    overdue: !closed && elapsed > 7 * 86400000
  };
}
