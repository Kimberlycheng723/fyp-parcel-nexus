import { Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';

export const MAX_ISSUE_PHOTOS = 3;

export function IssuePhotoUpload({ photos, onAdd, disabled = false, hint }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const atLimit = photos.length >= MAX_ISSUE_PHOTOS;

  return <div className="dispute-form-field issue-evidence-field">
    <span>Photos <small>(optional)</small></span>
    {hint && <p className="issue-photo-hint">{hint}</p>}
    <div
      className={`dispute-evidence-dropzone${dragging && !disabled && !atLimit ? ' dragging' : ''}${disabled ? ' is-disabled' : ''}`}
      aria-disabled={disabled}
      onDragEnter={event => { event.preventDefault(); setDragging(true); }}
      onDragOver={event => event.preventDefault()}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) onAdd(event.dataTransfer.files);
      }}
    >
      <span className="dispute-upload-icon"><Upload size={20} aria-hidden="true" /></span>
      <div className="dispute-upload-prompt">
        Drag and drop or <button type="button" disabled={disabled || atLimit} onClick={() => inputRef.current?.click()}>browse</button> to upload photos
      </div>
      <small>JPG, JPEG, or PNG up to 5 MB each · {photos.length}/{MAX_ISSUE_PHOTOS} uploaded</small>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" multiple disabled={disabled || atLimit}
        onChange={event => {
          onAdd(event.target.files);
          event.target.value = '';
        }} />
    </div>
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
