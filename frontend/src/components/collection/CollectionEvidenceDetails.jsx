import { MissingPhoto } from '../common/MissingPhoto.jsx';
import { useEffect, useState } from 'react';
import { getParcelRegistrationPhoto } from '../../services/api.js';
import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { PhotoZoom } from '../parcels/ParcelDetailSections.jsx';

export function CollectionEvidenceDetails({ parcel, children, samplePhoto }) {
  const [registrationPhoto, setRegistrationPhoto] = useState('');
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    setRegistrationPhoto('');
    if (samplePhoto || !parcel.parcel_photo_url) return;
    const controller = new AbortController();
    let url;
    getParcelRegistrationPhoto(parcel.parcel_photo_url, { signal: controller.signal }).then(({ blob }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setRegistrationPhoto(url);
    }).catch(() => {});
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [parcel.parcel_photo_url, samplePhoto]);
  const photo = samplePhoto || registrationPhoto;
  return <div className="collection-evidence-details">
    <button type="button" className="collection-evidence-thumbnail has-photo" aria-label="Enlarge parcel registration photo" disabled={!photo} onClick={() => setZoom(true)}>{photo
      ? <img src={photo} alt="Parcel registration photo" onError={() => setRegistrationPhoto('')} />
      : <MissingPhoto />}</button>
    <div><span className="collection-evidence-courier">{parcel.courier_name || 'Courier not recorded'}</span>
      {parcel.registered_at && <p>Arrived: {formatParcelTableDateTime(parcel.registered_at)}</p>}
      {children}
    </div>
    {zoom && photo && <PhotoZoom src={photo} title="Parcel registration photo" onClose={() => setZoom(false)} />}
  </div>;
}
