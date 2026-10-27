import { LogOut } from 'lucide-react';
import { useEffect, useRef } from 'react';

export function ParcelRegistrationExitDialog({ busy, uploading, error, onCancel, onDiscard, onSave }) {
  const dialog = useRef(null), cancel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    const element = dialog.current;
    element.showModal(); document.body.style.overflow = 'hidden'; cancel.current.focus();
    return () => { element.close(); document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} className="parcel-registration-exit-dialog workspace-theme-surface" aria-labelledby="registration-exit-title" aria-describedby="registration-exit-description" aria-busy={busy}
    onCancel={event=>{event.preventDefault();if(!busy)onCancel();}}>
    <LogOut size={24} aria-hidden="true" />
    <h2 id="registration-exit-title">Exit Registration?</h2>
    <p id="registration-exit-description">You have an unfinished parcel registration. Would you like to save your progress and continue later?</p>
    {uploading && <p role="status">Please wait for the photo upload before saving.</p>}
    {error && <p className="parcel-form-error" role="alert">{error}</p>}
    <div className="parcel-registration-exit-actions">
      <button ref={cancel} type="button" className="parcel-secondary-button" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="parcel-registration-discard" disabled={busy} onClick={onDiscard}>Exit Without Saving</button>
      <button type="button" className="parcel-primary-button" disabled={busy || uploading} onClick={onSave}>{busy ? 'Please wait...' : 'Save & Exit'}</button>
    </div>
  </dialog>;
}
