import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

export function IssuePhotoLightbox({ photo, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const focus = document.activeElement;
    const dialog = ref.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (focus?.isConnected) focus.focus();
    };
  }, []);
  return <dialog className="issue-photo-lightbox" ref={ref} aria-label={photo.label}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <button type="button" title="Close preview" aria-label="Close preview" onClick={onClose}><X size={22} aria-hidden="true" /></button>
    <img src={photo.url} alt={photo.label} />
  </dialog>;
}
