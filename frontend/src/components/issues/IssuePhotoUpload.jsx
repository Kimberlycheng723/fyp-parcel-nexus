import { Camera, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GuidedParcelCamera } from '../common/GuidedParcelCamera.jsx';
import { PhotoUploadArtwork } from '../common/PhotoUploadArtwork.jsx';
import { ISSUE_PHOTO_ACCEPT } from '../../utils/issuePhotoFormats.js';

export const MAX_ISSUE_PHOTOS = 3;

export function IssuePhotoUpload({ photos, onAdd, disabled = false, hint }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const atLimit = photos.length >= MAX_ISSUE_PHOTOS;
  const locked = disabled || atLimit;

  return <div className="dispute-form-field issue-evidence-field">
    <span>Photos <small>(optional)</small></span>
    {hint && <p className="issue-photo-hint">{hint}</p>}
    <div
      className={`trace-photo-dropzone dispute-evidence-dropzone${dragging && !locked ? ' is-dragging' : ''}${disabled ? ' is-disabled' : ''}`}
      aria-disabled={disabled}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = locked ? 'none' : 'copy';
        if (!locked) setDragging(true);
      }}
      onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        if (!locked) onAdd(event.dataTransfer.files);
      }}
    >
      <PhotoUploadArtwork />
      <div className="trace-upload-copy">
        <p><span className="trace-upload-drop-prompt">Drop your photos here, or </span>
          <button className="trace-photo-browse" type="button" disabled={locked} onClick={() => inputRef.current?.click()}>
            <span className="trace-upload-drop-prompt">browse</span><span className="trace-upload-touch-prompt">Upload photos</span>
          </button></p>
        <p>JPEG, PNG or WebP up to 5 MB · {photos.length}/{MAX_ISSUE_PHOTOS} uploaded</p>
      </div>
      <div className="trace-upload-divider" aria-hidden="true">or</div>
      <button type="button" className="secondary-button trace-photo-camera" disabled={locked} onClick={() => setCameraOpen(true)}>
        <Camera size={20} aria-hidden="true" />Take Photo
      </button>
      <input ref={inputRef} type="file" accept={ISSUE_PHOTO_ACCEPT} multiple hidden disabled={locked}
        onChange={event => {
          onAdd(event.target.files);
          event.target.value = '';
        }} />
    </div>
    {cameraOpen && createPortal(<GuidedParcelCamera generalPhoto onClose={() => setCameraOpen(false)}
      onUse={file => { setCameraOpen(false); if (!locked) onAdd([file]); }} />, document.body)}
    {photos.length > 0 && <div className="dispute-evidence-previews">
      {photos.map(({ id, name, size, url, onRemove }) => (
        <figure key={id}>
          {url ? <img src={url} alt={name} /> : <div className="dispute-evidence-unavailable">Image unavailable</div>}
          <figcaption>
            <span title={name}>{name}</span>
            {size != null && <small>{(size / (1024 * 1024)).toFixed(1)} MB</small>}
          </figcaption>
          <button type="button" disabled={disabled} aria-label={`Remove ${name}`} onClick={onRemove}><X size={15} aria-hidden="true" /></button>
        </figure>
      ))}
    </div>}
  </div>;
}
