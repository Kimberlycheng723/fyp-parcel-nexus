import { parcelRoomLabel } from './parcelRooms.js';
import { csvCell, csvMalaysiaDateTime as date } from './csv.js';

const status = row => {
  const value = row.display_status || row.status;
  if (value === 'COLLECTED') return 'Collected';
  if (value === 'OVERDUE' || row.is_overdue) return 'Overdue';
  return value === 'PENDING_COLLECTION' || value === 'PENDING' ? 'Pending Collection' : '';
};

const columns = [
  ['Tracking number', row => row.tracking_number],
  ['Unit', row => row.unit_full_code],
  ['Courier', row => row.courier_name],
  ['Parcel room', parcelRoomLabel],
  ['Registered', row => date(row.created_at)],
  ['Registered by', row => row.registered_by_name],
  ['Collection deadline', row => date(row.collection_deadline)],
  ['Collected', row => date(row.collected_at)],
  ['Collected by', row => row.collected_by_name],
  ['Verified by', row => row.verified_by_name],
  ['Status', status]
];

export function buildParcelCsv(rows) {
  return [columns.map(([heading]) => heading), ...rows.map(row => columns.map(([, getValue]) => getValue(row)))]
    .map(row => row.map(value => csvCell(value)).join(','))
    .join('\r\n');
}
