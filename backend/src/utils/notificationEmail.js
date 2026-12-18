import { ACTIVE_SESSIONS_PATH } from './securityAlerts.js';

export const REQUIRED_EMAIL_TYPES = new Set(['PASSWORD_RESET_COMPLETED', 'ACCOUNT_EMAIL_CHANGED']);

const ISSUE_ACTIONS = {
  ISSUE_REPORTED: 'Review issue',
  ISSUE_ON_BEHALF: 'View issue',
  ISSUE_STAFF_REPLY: 'Read reply',
  ISSUE_RESIDENT_REPLY: 'Read reply',
  ISSUE_REVIEW: 'View issue',
  ISSUE_CLOSED: 'View resolution'
};

export function notificationEmailPresentation({ type, related_parcel_id: parcelId, related_dispute_id: issueId }, variant, role) {
  if (type === 'DISPUTE_UPDATED') return {
    group: 'issue', actionLabel: ISSUE_ACTIONS[variant] || 'Open issue',
    actionPath: !issueId ? '/issues' : role === 'RESIDENT' ? `/issues/${issueId}` : `/issues?dispute_id=${issueId}`
  };
  if (type === 'NEW_DEVICE_SIGN_IN') return { group: 'security', actionPath: ACTIVE_SESSIONS_PATH, actionLabel: 'Review active sessions' };
  if (type === 'PASSWORD_CHANGED') return { group: 'security', actionPath: '/forgot-password', actionLabel: 'Reset password' };
  if (REQUIRED_EMAIL_TYPES.has(type)) return { group: 'security', required: true };
  if (type === 'PARCEL_COLLECTED') return { group: 'collection', actionPath: '/dashboard?tab=history', actionLabel: 'View collection history' };
  if (type === 'PARCEL_REMOVED') return { group: 'parcel-removed' };
  if (variant === 'PREVIOUS_UNIT') return { group: 'record' };
  const group = {
    PARCEL_OVERDUE: 'reminder',
    PARCEL_ROOM_CHANGED: 'record'
  }[type] || 'parcel';
  return {
    group,
    ...(parcelId ? { actionPath: `/dashboard?parcel_id=${encodeURIComponent(parcelId)}`, actionLabel: 'View parcel' }
      : ['parcel', 'reminder'].includes(group) ? { actionPath: '/dashboard', actionLabel: 'View parcels' } : {})
  };
}
