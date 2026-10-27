import { Barcode, Camera, CheckCircle2, Package, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { removeCollectionParcel, respondCollectionAddition } from '../services/api.js';
import { verificationError } from '../utils/collectionVerification.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { CollectionVerificationParcel } from './CollectionVerificationParcel.jsx';

export function CollectionVerificationFlow({ verification, disabled, mutate, pendingPhotos, onPhotoPending }) {
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');
  const selected = verification.parcels.find(parcel => parcel.parcel_id === selectedId);
  useEffect(() => {
    if (selectedId && verification.parcels.some(parcel => parcel.parcel_id === selectedId)) return;
    setSelectedId(verification.parcels.find(parcel => parcel.barcode_status === 'MATCHED' && !parcel.photo_present)?.parcel_id || null);
  }, [verification.parcels, selectedId]);
  const scanned = verification.parcels.filter(parcel => parcel.barcode_status === 'MATCHED').length;
  const allReady = pendingPhotos.size === 0 && verification.parcels.every(parcel => parcel.barcode_status === 'MATCHED' && parcel.photo_present);
  const locked = disabled || pendingPhotos.size > 0;
  async function respond(request, decision) {
    if (locked) return;
    setError('');
    try { await mutate(id => respondCollectionAddition(id, request.request_id, decision)); }
    catch (failure) { setError(verificationError(failure)); }
  }
  async function remove(parcel) {
    if (locked || !window.confirm(`Remove ${parcel.registered_tracking_number} from this collection? It will remain waiting and will not be collected.`)) return;
    setError('');
    try { await mutate(id => removeCollectionParcel(id, parcel.parcel_id)); if (selectedId === parcel.parcel_id) setSelectedId(null); }
    catch (failure) { setError(verificationError(failure)); }
  }
  return <div className="collection-verification-workspace">
    <section className="collection-verification-task" aria-label="Parcel photos">
      <div className="collection-tracking-entry"><h2>{allReady ? 'All parcels verified' : 'Parcel photos'}</h2>
        <p role="status">{scanned} of {verification.parcels.length} scanned by the guard</p>
        {error && <p className="collection-inline-error" role="alert">{error}</p>}
      </div>
      {selected ? <CollectionVerificationParcel key={`${verification.session_id}:${selected.parcel_id}`} parcel={selected} sessionId={verification.session_id}
        index={verification.parcels.indexOf(selected)} total={verification.parcels.length} disabled={Boolean(disabled)} mutate={mutate}
        onPhotoPending={onPhotoPending} onPhotoUploaded={() => setSelectedId(null)} />
        : <div className="collection-next-parcel" role="status"><span className="collection-parcel-icon">{allReady ? <CheckCircle2 size={24} /> : <Barcode size={24} />}</span>
          <h3>{allReady ? 'Ready to collect' : 'Waiting for the guard to scan'}</h3>
          <p>{allReady ? 'Confirm your collection below.' : 'Your parcel will appear here when its barcode is scanned.'}</p></div>}
    </section>
    <aside className="collection-selected-parcels" aria-labelledby="collection-selected-title">
      <h2 id="collection-selected-title">Selected parcels <span>{verification.parcels.length}</span></h2>
      {(verification.pending_additions || []).map(request => <section className="collection-addition-request" key={request.request_id} aria-label={`Add ${request.tracking_number}`}>
        <strong>Add this parcel?</strong><p>{request.tracking_number} · {request.courier_name}</p>
        <div><button type="button" disabled={Boolean(locked)} onClick={() => respond(request, 'DECLINE')}>Decline</button>
          <button type="button" disabled={Boolean(locked)} onClick={() => respond(request, 'ACCEPT')}>Accept parcel</button></div>
      </section>)}
      <ul>{verification.parcels.map(parcel => {
        const matched = parcel.barcode_status === 'MATCHED', ready = matched && parcel.photo_present && !pendingPhotos.has(parcel.parcel_id);
        return <li key={parcel.parcel_id} className={selected?.parcel_id === parcel.parcel_id ? 'is-current' : ''}>
          <span className={`collection-checklist-icon ${ready ? 'ready' : ''}`} aria-hidden="true">{ready ? <CheckCircle2 size={20} /> : <Package size={20} />}</span>
          <div><strong>{parcel.registered_tracking_number}</strong><p>{parcel.courier_name || 'Courier not recorded'} · {parcelRoomLabel(parcel)}</p>
            <span>{pendingPhotos.has(parcel.parcel_id) ? 'Photo awaiting upload' : ready ? 'Verified' : matched ? 'Photo needed' : 'Waiting for guard scan'}</span>
            {matched && <button type="button" disabled={Boolean(locked)} aria-label={`${ready ? 'Review' : 'Take photo for'} ${parcel.registered_tracking_number}`}
              onClick={() => setSelectedId(parcel.parcel_id)}>{ready ? 'Review' : <><Camera size={14} /> Take photo</>}</button>}
          </div>
          <button className="collection-remove-parcel" type="button" disabled={Boolean(locked) || verification.parcels.length <= 1}
            title="Remove from collection" aria-label={`Remove ${parcel.registered_tracking_number} from collection`} onClick={() => remove(parcel)}><X size={16} /></button>
        </li>;
      })}</ul>
    </aside>
  </div>;
}
