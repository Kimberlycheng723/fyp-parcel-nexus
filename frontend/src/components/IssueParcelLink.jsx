import { navigate } from '../utils/navigation.js';

export function IssueParcelLink({ parcel }) {
  if (!parcel?.parcel_id || !parcel.tracking_number) return parcel?.tracking_number || 'Not provided';
  const href = `/parcels?parcel_id=${encodeURIComponent(parcel.parcel_id)}`;
  return <a className="issue-parcel-detail-link" href={href} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  }}>{parcel.tracking_number}</a>;
}
