import { Camera, ImagePlus, Paperclip, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GuidedParcelCamera } from '../common/GuidedParcelCamera.jsx';
import { isIssuePhoto, ISSUE_PHOTO_ACCEPT, PHOTO_FORMATS } from '../../utils/issuePhotoFormats.js';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS = 3;

function PhotoDraft({ photo, onRemove, disabled }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(photo);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  return <div className="issue-chat-photo-draft">
    {url && <img src={url} alt="Photo to send" />}
    <span>{photo.name}</span>
    <button type="button" aria-label={`Remove ${photo.name}`} title="Remove attached photo" disabled={disabled} onClick={onRemove}><X size={16} /></button>
  </div>;
}

export function IssueChatAttachment({ photos, onChange, disabled, preview = false, icon: Icon = Paperclip }) {
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const input = useRef(null);
  const trigger = useRef(null);
  const root = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const dismiss = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function select(files) {
    if (!files.length) return;
    if (photos.length + files.length > MAX_PHOTOS) {
      setError(`You can attach up to ${MAX_PHOTOS} photos per message.`);
      return;
    }
    if (files.some(file => !isIssuePhoto(file) || !file.size || file.size > MAX_BYTES)) {
      setError(`Choose ${PHOTO_FORMATS} photos up to 5 MB each.`);
      return;
    }
    setError('');
    onChange(current => [...current, ...files]);
  }

  function gallery() {
    setOpen(false);
    trigger.current?.focus();
    input.current?.click();
  }

  if (preview) return photos.map((photo, index) => <PhotoDraft key={index} photo={photo} disabled={disabled}
    onRemove={() => onChange(current => current.filter((_, i) => i !== index))} />);

  const atLimit = photos.length >= MAX_PHOTOS;

  return <div ref={root} className="issue-chat-attachment"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    }}>
    <input ref={input} hidden type="file" multiple accept={ISSUE_PHOTO_ACCEPT} aria-label="Choose chat photos"
      onChange={event => { select(Array.from(event.target.files || [])); event.target.value = ''; }} />
    <button ref={trigger} className="issue-chat-attach-trigger" type="button" title={atLimit ? '3 photos attached' : 'Attach photos'} aria-label="Attach photos"
      aria-expanded={open && !disabled && !atLimit} aria-controls={open && !disabled && !atLimit ? id : undefined} disabled={disabled || atLimit}
      onClick={() => { setError(''); setOpen(value => !value); }}><Icon size={20} aria-hidden="true" /></button>
    {open && !disabled && !atLimit && <div className="issue-chat-photo-options" id={id}>
      <button type="button" onClick={gallery}><ImagePlus size={16} aria-hidden="true" /> Choose from Gallery</button>
      <button type="button" onClick={() => { setOpen(false); trigger.current?.focus(); setCamera(true); }}><Camera size={16} aria-hidden="true" /> Take Photo</button>
    </div>}
    {error && <p className="issue-chat-photo-error" role="alert">{error}</p>}
    {camera && createPortal(<GuidedParcelCamera generalPhoto onClose={() => setCamera(false)}
      onUse={file => { if (file) select([file]); setCamera(false); }} onUpload={gallery} />, document.body)}
  </div>;
}
