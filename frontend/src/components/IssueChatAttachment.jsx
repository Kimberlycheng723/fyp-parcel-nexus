import { Camera, ImagePlus, Paperclip, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GuidedParcelCamera } from './GuidedParcelCamera.jsx';
import { isIssuePhoto, ISSUE_PHOTO_ACCEPT, PHOTO_FORMATS } from '../utils/issuePhotoFormats.js';

const MAX_BYTES = 5 * 1024 * 1024;

export function IssueChatAttachment({ photo, onChange, disabled, preview = false, icon: Icon = Paperclip }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const input = useRef(null);
  const trigger = useRef(null);
  const root = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!photo || !preview) { setUrl(''); return; }
    const next = URL.createObjectURL(photo);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo, preview]);

  useEffect(() => {
    if (!open) return;
    const dismiss = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function select(file) {
    if (!file) return;
    if (!isIssuePhoto(file) || !file.size || file.size > MAX_BYTES) {
      setError(`Choose a ${PHOTO_FORMATS} photo up to 5 MB.`);
      return;
    }
    setError('');
    onChange(file);
  }

  function gallery() {
    setOpen(false);
    trigger.current?.focus();
    input.current?.click();
  }

  if (preview) return photo && <div className="issue-chat-photo-draft">
    {url && <img src={url} alt="Photo to send" />}
    <span>{photo.name}</span>
    <button type="button" aria-label="Remove attached photo" title="Remove attached photo" disabled={disabled} onClick={() => onChange(null)}><X size={16} /></button>
  </div>;

  return <div ref={root} className="issue-chat-attachment"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    }}>
    <input ref={input} hidden type="file" accept={ISSUE_PHOTO_ACCEPT} aria-label="Choose chat photo"
      onChange={event => { select(event.target.files?.[0]); event.target.value = ''; }} />
    <button ref={trigger} className="issue-chat-attach-trigger" type="button" title="Attach photo" aria-label="Attach photo"
      aria-expanded={open && !disabled} aria-controls={open && !disabled ? id : undefined} disabled={disabled}
      onClick={() => { setError(''); setOpen(value => !value); }}><Icon size={20} aria-hidden="true" /></button>
    {open && !disabled && <div className="issue-chat-photo-options" id={id}>
      <button type="button" onClick={gallery}><ImagePlus size={16} aria-hidden="true" /> Choose from gallery</button>
      <button type="button" onClick={() => { setOpen(false); trigger.current?.focus(); setCamera(true); }}><Camera size={16} aria-hidden="true" /> Take photo</button>
    </div>}
    {error && <p className="issue-chat-photo-error" role="alert">{error}</p>}
    {camera && createPortal(<GuidedParcelCamera generalPhoto onClose={() => setCamera(false)}
      onUse={file => { select(file); setCamera(false); }} onUpload={gallery} />, document.body)}
  </div>;
}
