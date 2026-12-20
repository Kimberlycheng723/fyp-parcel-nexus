import { Image } from 'lucide-react';
import artwork from '../../assets/photo-unavailable.png';

export function MissingPhoto() {
  return <i className="missing-photo-art" style={{ '--missing-photo-image': `url(${artwork})` }} aria-hidden="true" />;
}

export function ParcelPhotoPlaceholder({ loading = false }) {
  return <div className="parcel-evidence-placeholder" aria-hidden="true">
    {!loading && <Image className="parcel-evidence-empty-icon" strokeWidth={1.5} />}
  </div>;
}
