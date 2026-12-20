import { useState } from 'react';
import { PhotoZoom } from '../parcels/ParcelDetailSections.jsx';
import { MissingPhoto } from '../common/MissingPhoto.jsx';

export function IssueAttachmentPreview({ photo, className }) {
  const [isOpen, setIsOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState(null);
  const title = photo.original_filename || 'Issue attachment';
  if (failedUrl === photo.url) return <span className={className} role="img" aria-label="Photo unavailable"><MissingPhoto /></span>;

  return <>
    <button type="button" className={['issue-attachment-trigger', className].filter(Boolean).join(' ')}
      aria-label={`Enlarge ${title}`} aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
      <img src={photo.url} alt="" onError={() => setFailedUrl(photo.url)} />
    </button>
    {isOpen && <PhotoZoom src={photo.url} title={title} onClose={() => setIsOpen(false)} />}
  </>;
}
