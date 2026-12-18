import { issueNotificationPath } from './disputes.js';
import { ACTIVE_SESSIONS_PATH } from './securityAlerts.js';

export const PARCEL_NOTIFICATION_TYPES = new Set([
  'PARCEL_ARRIVAL', 'PARCEL_OVERDUE', 'PARCEL_UNIT_CHANGED', 'PARCEL_ROOM_CHANGED',
  'PARCEL_COLLECTED', 'COLLECTION_REVERSED', 'PARCEL_REMOVED'
]);

export const SECURITY_NOTIFICATION_TYPES = new Set([
  'NEW_DEVICE_SIGN_IN', 'PASSWORD_CHANGED', 'PASSWORD_RESET_COMPLETED', 'ACCOUNT_EMAIL_CHANGED'
]);

export function notificationPath(notification, isResident) {
  if (notification.type === 'NEW_DEVICE_SIGN_IN') return ACTIVE_SESSIONS_PATH;
  if (['PASSWORD_CHANGED', 'PASSWORD_RESET_COMPLETED', 'ACCOUNT_EMAIL_CHANGED'].includes(notification.type)) return '/dashboard?account_settings=security';
  if (notification.type === 'DISPUTE_UPDATED') return issueNotificationPath(notification, isResident);
  if (notification.type === 'PARCEL_COLLECTED') return '/dashboard?tab=history';
  if (PARCEL_NOTIFICATION_TYPES.has(notification.type) && notification.related_parcel_id) {
    return `/dashboard?parcel_id=${encodeURIComponent(notification.related_parcel_id)}`;
  }
  // Grouped arrivals and overdue reminders cover several parcels, so they open My Parcels.
  if (['PARCEL_ARRIVAL', 'PARCEL_OVERDUE'].includes(notification.type)) return '/dashboard';
  return null;
}
