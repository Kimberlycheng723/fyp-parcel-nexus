import { useState } from 'react';
import { cancelCollectionVerification, removeCollectionParcel } from '../../services/api.js';
import { verificationError } from '../../utils/collectionVerification.js';
import { CollectionVerificationParcel } from './CollectionVerificationParcel.jsx';
import { CollectionConfirmationDialog } from './CollectionConfirmationDialog.jsx';
import { parcelRoomLabel } from '../../utils/parcelRooms.js';

export function CollectionVerificationFlow({ verification, disabled, mutate, pendingPhotos, onPhotoPending, samplePhoto }) {
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(null);
  const [acting, setActing] = useState(false);
  const locked = disabled || pendingPhotos.size > 0 || acting;
  const lastParcel = verification.parcels.length === 1;
  async function remove() {
    if (locked || !removing) return;
    setActing(true); setError('');
    try {
      await mutate(id => lastParcel ? cancelCollectionVerification(id, removing.parcel_id) : removeCollectionParcel(id, removing.parcel_id));
      setRemoving(null);
    } catch (failure) { setError(verificationError(failure)); setRemoving(null); }
    finally { setActing(false); }
  }
  return <div className="collection-resident-verification-list">
    <h2 className="collection-verification-room-heading">{verification.parcels[0] ? parcelRoomLabel(verification.parcels[0]) : 'Parcel room'} · {verification.parcels.length} {verification.parcels.length === 1 ? 'parcel' : 'parcels'}</h2>
    {error && <p className="collection-inline-error" role="alert">{error}</p>}
    {verification.parcels.map((parcel, index) => <section className="collection-resident-verification-row" key={parcel.parcel_id}>
      <header><div><strong>{parcel.registered_tracking_number}</strong></div>
        {parcel.barcode_status !== 'MATCHED' && <button className="collection-remove-link" type="button" disabled={Boolean(locked)} onClick={() => setRemoving(parcel)}>Remove</button>}
      </header>
      <CollectionVerificationParcel compact parcel={parcel} sessionId={verification.session_id} index={index} total={verification.parcels.length}
        disabled={Boolean(disabled || acting)} mutate={mutate} onPhotoPending={onPhotoPending} samplePhoto={samplePhoto} />
    </section>)}
    {removing && <CollectionConfirmationDialog action={lastParcel ? 'cancel-last-parcel' : 'remove'}
      busy={acting} onClose={() => setRemoving(null)} onConfirm={remove} />}
  </div>;
}
