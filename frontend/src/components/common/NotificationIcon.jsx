import { Clock3, Inbox, KeyRound, MessageSquare, Package, QrCode } from 'lucide-react';
import { PARCEL_NOTIFICATION_TYPES, SECURITY_NOTIFICATION_TYPES } from '../../utils/notificationDestinations.js';

export function NotificationIcon({ type }) {
  const [Icon, label, tone] = SECURITY_NOTIFICATION_TYPES.has(type) ? [KeyRound, 'Authentication', 'dispute']
    : type === 'PARCEL_OVERDUE' ? [Clock3, 'Parcel overdue', 'overdue']
    : type === 'DISPUTE_UPDATED' ? [MessageSquare, 'Issues', 'dispute']
    : type === 'PARCEL_COLLECTED' || type === 'COLLECTION_REVERSED' ? [QrCode, 'Collections', 'parcel']
    : PARCEL_NOTIFICATION_TYPES.has(type) ? [Package, 'Parcels', 'parcel'] : [Inbox, 'Notification', 'parcel'];
  return <span className={`notification-icon ${tone}`} role="img" aria-label={label} title={label}>
    <Icon size={18} aria-hidden="true" />
  </span>;
}
