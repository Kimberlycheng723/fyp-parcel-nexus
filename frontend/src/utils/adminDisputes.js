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

function latestActivityTime(dispute) {
  return [dispute.latest_activity_at, dispute.updated_at, dispute.created_at]
    .map(value => Date.parse(value)).find(Number.isFinite);
}

export function adminIssueLastUpdated(dispute, now = Date.now()) {
  const lastActivity = latestActivityTime(dispute);
  if (lastActivity === undefined || lastActivity > now) return null;
  const seconds = Math.floor((now - lastActivity) / 1000);
  const unit = seconds < 3600 ? 'minute' : seconds < 86400 ? 'hour' : 'day';
  const divisor = unit === 'minute' ? 60 : unit === 'hour' ? 3600 : 86400;
  const relative = seconds < 60 ? 'just now' : new Intl.RelativeTimeFormat('en-GB', { numeric: 'always' }).format(-Math.floor(seconds / divisor), unit);
  return { label: `Updated ${relative}`, dateTime: new Date(lastActivity).toISOString() };
}

export function adminIssueInactivity(dispute, now = Date.now()) {
  if (dispute.status === 'RESOLVED') return null;
  const lastActivity = latestActivityTime(dispute);
  if (lastActivity === undefined || lastActivity > now) return null;
  const days = Math.floor((now - lastActivity) / 86400000);
  if (days < 7) return null;
  return {
    tone: 'urgent',
    label: `Inactive · ${days} days`,
    description: `No update for ${days} days`,
    lastActivity: new Date(lastActivity).toISOString()
  };
}
