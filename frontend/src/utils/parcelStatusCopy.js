export const PENDING_COLLECTION_LABEL = 'Pending Collection';

export function issueParcelStatusLabel(parcel, now = Date.now()) {
  const status = String(parcel?.status || '').toUpperCase();
  const displayStatus = String(parcel?.display_status || '').toUpperCase();
  if (status === 'COLLECTED' || displayStatus === 'COLLECTED') return 'Collected';
  if (status === 'CANCELLED' || displayStatus === 'CANCELLED') return 'Cancelled';
  if (parcel?.is_overdue || status === 'OVERDUE' || displayStatus === 'OVERDUE') return 'Overdue';
  if (['PENDING', 'PENDING_COLLECTION'].includes(status || displayStatus)) {
    return Date.parse(parcel.collection_deadline) < now ? 'Overdue' : PENDING_COLLECTION_LABEL;
  }
  return '';
}

export function parcelHistoryStatusLabel(value) {
  const text = String(value);
  switch (text.trim().toLowerCase().replaceAll('_', ' ')) {
    case 'awaiting collection':
    case 'pending collection':
    case 'pending':
      return PENDING_COLLECTION_LABEL;
    default:
      return text;
  }
}
