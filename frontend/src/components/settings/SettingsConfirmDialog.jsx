import { useEffect, useId, useRef } from 'react';

export function SettingsConfirmDialog({ title, children, confirmLabel, onCancel, onConfirm, busy = false, danger = false }) {
  const id = useId(), ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} className="issue-handler-confirm issue-status-confirm settings-confirm-dialog workspace-theme-surface"
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-copy`} aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h3 id={`${id}-title`}>{title}</h3>
    <p id={`${id}-copy`}>{children}</p>
    <div>
      <button type="button" className="dispute-secondary-button" autoFocus disabled={busy} onClick={onCancel}>{onConfirm ? 'Cancel' : 'Close'}</button>
      {onConfirm && <button type="button" className={danger ? 'danger-confirm-button' : 'dispute-primary-button'} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>}
    </div>
  </dialog>;
}
