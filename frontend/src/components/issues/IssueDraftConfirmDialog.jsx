import { FileClock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import parcelDeleteArt from '../../assets/parcel-delete-confirm.png';

export function IssueDraftConfirmDialog({ action, onConfirm, onClose }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const discard = action === 'discard';

  useEffect(() => {
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    const dialog = dialogRef.current;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (previousFocus?.isConnected && !previousFocus.disabled) previousFocus.focus();
    };
  }, []);

  async function confirm() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await onConfirm(); }
    finally { onClose(); }
  }

  return <dialog ref={dialogRef} className="issue-draft-confirm-dialog dispute-delete-modal workspace-theme-surface"
    aria-labelledby="issue-draft-confirm-title" aria-describedby="issue-draft-confirm-description" aria-busy={busy}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const buttons = dialogRef.current.querySelectorAll('button:not(:disabled)');
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}
    onCancel={event => { event.preventDefault(); if (!busyRef.current) onClose(); }}>
    {discard ? <img className="parcel-delete-confirm-art" src={parcelDeleteArt} alt="" />
      : <span><FileClock size={23} aria-hidden="true" /></span>}
    <h2 id="issue-draft-confirm-title">{discard ? 'Start a new report?' : 'Reload your saved draft?'}</h2>
    <p id="issue-draft-confirm-description">{discard
      ? 'Starting a new report will permanently delete your saved draft and any attached photos. This action cannot be undone.'
      : 'Unsaved changes in this tab will be replaced by the latest saved draft.'}</p>
    <div className={discard ? 'logout-confirm-actions' : 'issue-draft-confirm-actions'}>
      <button ref={cancelRef} type="button" className={discard ? 'secondary-button' : 'dispute-secondary-button'} disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className={discard ? 'danger-confirm-button' : 'dispute-primary-button'} aria-busy={busy} disabled={busy} onClick={confirm}>
        {discard ? 'Start New Report' : 'Reload Draft'}
      </button>
    </div>
  </dialog>;
}
