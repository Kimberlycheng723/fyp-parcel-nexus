import { MissingPhoto, ParcelPhotoPlaceholder } from '../common/MissingPhoto.jsx';
import { RefreshCw, ZoomIn } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest, getParcelRegistrationPhoto, getResidentParcelDetails } from '../../services/api.js';
import { getAccessToken } from '../../services/tokenStorage.js';
import { IssuePhotoLightbox } from './IssuePhotoLightbox.jsx';

export function IssueParcelPhoto({ parcel }) {
  const { token, user } = useAuth();
  const [photo, setPhoto] = useState({ state: 'loading', url: '' });
  const [enlarged, setEnlarged] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const objectUrls = [];
    const controller = new AbortController();
    const current = () => active && getAccessToken() === token;
    const update = value => { if (current()) setPhoto(value); };
    setPhoto({ state: 'loading', url: '' });
    setEnlarged(false);
    async function load() {
      try {
        const options = { accessToken: token, signal: controller.signal };
        const result = ['ADMIN', 'GUARD'].includes(user.role)
          ? await apiRequest(`/parcels/${parcel.parcel_id}`, options)
          : await getResidentParcelDetails(parcel.parcel_id, options);
        if (!current()) return;
        if (!result.parcel) throw new Error('Parcel unavailable.');
        if (!result.parcel.parcel_photo_url) { update({ state: 'empty', url: '' }); return; }
        const { blob } = await getParcelRegistrationPhoto(result.parcel.parcel_photo_url, options);
        if (!current()) return;
        const url = URL.createObjectURL(blob);
        objectUrls.push(url);
        update({ state: 'ready', url });
      } catch {
        update({ state: 'error', url: '' });
      }
    }
    void load();
    return () => { active = false; controller.abort(); objectUrls.forEach(url => URL.revokeObjectURL(url)); };
  }, [parcel.parcel_id, user.role, token, retry]);

  return <div className="issue-parcel-photos">
    <figure className="issue-parcel-registration-photo">
    <figcaption className="sr-only">Registration</figcaption>
    <div className="issue-parcel-photo-stage">
      {photo.state === 'ready' ? <><img src={photo.url} alt={`Registration photo of parcel ${parcel.tracking_number}`}
        onError={() => { setPhoto({ state: 'error', url: '' }); setEnlarged(false); }} />
        <button className="issue-parcel-photo-zoom" type="button" title="Enlarge registration photo" aria-label="Enlarge registration photo" onClick={() => setEnlarged(true)}><ZoomIn size={19} aria-hidden="true" /></button></>
        : photo.state === 'loading' ? <span className="sr-only" role="status">Loading photo</span>
        : photo.state === 'empty' ? <><ParcelPhotoPlaceholder /><span className="sr-only" role="status">No registration photo</span></>
        : <span role="status"><MissingPhoto />Photo unavailable
          <button type="button" onClick={() => setRetry(value => value + 1)} aria-label="Retry Photo"><RefreshCw size={14} aria-hidden="true" />Retry Photo</button>
        </span>}
    </div>
    {enlarged && photo.state === 'ready' && <IssuePhotoLightbox photo={{ url: photo.url, label: `Registration photo of parcel ${parcel.tracking_number}` }} onClose={() => setEnlarged(false)} />}
  </figure>
  </div>;
}
