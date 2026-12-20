import { useRef, useState } from 'react';
import { apiRequest } from '../../services/api.js';
import { ParcelDetailsDialog } from '../parcels/ParcelDetailsDialog.jsx';
import { ParcelEditModal } from '../../pages/ParcelManagementPage.jsx';

// Opens the parcel record on top of the issue so staff keep their place.
// Ctrl/Cmd-click and middle-click still open the Parcels page in a new tab.
export function IssueParcelLink({ parcel, onParcelUpdated }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const changed = useRef(false);
  if (!parcel?.parcel_id || !parcel.tracking_number) return parcel?.tracking_number || 'Not provided';
  const href = `/parcels?parcel_id=${encodeURIComponent(parcel.parcel_id)}`;

  async function open(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (loading) return;
    setLoading(true); setError('');
    try {
      const data = await apiRequest(`/parcels/${encodeURIComponent(parcel.parcel_id)}`);
      setDetails(data.parcel);
    } catch (failure) {
      setError(failure.message || 'Unable to load parcel details.');
    } finally {
      setLoading(false);
    }
  }

  function close() {
    setDetails(null);
    if (changed.current) { changed.current = false; onParcelUpdated?.(); }
  }

  return <>
    <a className="issue-parcel-detail-link" href={href} aria-busy={loading} onClick={open}>{parcel.tracking_number}</a>
    {error && <small className="issue-field-error" role="alert">{error}</small>}
    {details && <ParcelDetailsDialog key={details.parcel_id} parcel={details} onClose={close}
      renderEditor={({ editing, history, onEdit, onCancel, onDone, onBusyChange }) => <ParcelEditModal embedded parcel={details}
        editing={editing} sharedHistory={history} onEdit={onEdit} onClose={close} onCancel={onCancel} onBusyChange={onBusyChange}
        onSaved={async savedParcel => { setDetails(savedParcel); changed.current = true; onDone(); }}
        onError={() => {}} />} />}
  </>;
}
