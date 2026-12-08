import { useState } from 'react';
import { PhotoZoom } from './ParcelDetailSections.jsx';

export function IssueAttachmentPreview({ photo, className }) {
  const [isOpen, setIsOpen] = useState(false);
  const title = photo.original_filename || 'Issue attachment';

  return <>
    <button type="button" className={['issue-attachment-trigger', className].filter(Boolean).join(' ')}
      aria-label={`Enlarge ${title}`} aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
      <img src={photo.url} alt="" />
    </button>
    {isOpen && <PhotoZoom src={photo.url} title={title} onClose={() => setIsOpen(false)} />}
  </>;
}
