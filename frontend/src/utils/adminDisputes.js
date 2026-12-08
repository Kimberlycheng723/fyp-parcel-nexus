import { disputeIssueLabel, disputeStatusLabel, issueStatusOptions } from './disputes.js';

export const ADMIN_DISPUTE_STAGES = Object.freeze([
  { status: 'OPEN', label: disputeStatusLabel('OPEN'), tone: 'open' },
  { status: 'IN_REVIEW_GUARD', label: disputeStatusLabel('IN_REVIEW_GUARD'), tone: 'guard' },
  { status: 'ESCALATED', label: disputeStatusLabel('ESCALATED'), tone: 'escalated' },
  { status: 'IN_REVIEW_ADMIN', label: disputeStatusLabel('IN_REVIEW_ADMIN'), tone: 'admin' },
  { status: 'RESOLVED', label: disputeStatusLabel('RESOLVED'), tone: 'resolved' }
]);

export function adminCanMoveDispute(dispute, target, userId) {
  return staffCanMoveDispute(dispute, target, { role: 'ADMIN', user_id: userId });
}

export function staffCanMoveDispute(dispute, target, user) {
  return issueStatusOptions(dispute, user).some(option => option.status === target);
}

export function handlerInitials(name) {
  return String(name || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

export function adminIssueCardTitle(dispute) {
  return (dispute.issue_type === 'OTHER' && dispute.summary?.trim()) || disputeIssueLabel(dispute.issue_type);
}

export function issueOpenAge(dispute, now = Date.now()) {
  if (dispute.status === 'RESOLVED') return null;
  const reported = Date.parse(dispute.created_at);
  if (!Number.isFinite(reported) || reported > now) return null;
  const elapsed = now - reported;
  const minutes = Math.floor(elapsed / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const label = days ? `${days} ${days === 1 ? 'day' : 'days'}`
    : hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}`
      : minutes ? `${minutes} min` : 'less than 1 min';
  return {
    label,
    dateTime: new Date(reported).toISOString(),
    overdue: elapsed > 7 * 86400000
  };
}
