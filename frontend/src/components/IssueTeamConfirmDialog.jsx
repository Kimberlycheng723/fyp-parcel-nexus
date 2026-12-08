import { AlertCircle, CheckCircle2, UserPlus, UserMinus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ModalBackdrop } from './ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';

export function IssueTeamConfirmDialog({ action, person, container, busy, error, onCancel, onConfirm }) {
  const id = useId(), root = useRef(null), cancel = useRef(null);
  const [reason, setReason] = useState('');
  const content = {
    INVITE: [`Add ${person?.name} as a handler?`, 'They will be added immediately and notified. No acceptance is required.', 'Add handler'],
    LEAVE: ['Leave this issue?', 'You will no longer be responsible for handling this issue.', 'Leave Issue'],
    CANCEL: [`Cancel the invitation for ${person?.name}?`, 'This will release their reserved handler slot.', 'Cancel invitation'],
    DECLINE: ['Decline this invitation?', 'You will not be added as a handler. Your reserved slot will be released.', 'Decline invitation'],
    CLOSE: ['Close this issue?', 'Explain how the issue was resolved. The final resolution will be shared with the resident.', 'Close Issue']
  }[action];
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    const shell = !container && document.querySelector('.parcel-workspace-shell'), wasInert = shell?.inert;
    if (shell) shell.inert = true;
    document.body.style.overflow = 'hidden'; cancel.current?.focus();
    return () => {
      if (shell) shell.inert = wasInert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [container]);
  return createPortal(<ModalBackdrop className={`issue-handler-confirm-backdrop workspace-theme-surface${container ? '' : ' is-page-level'}`} onClose={onCancel} disabled={busy}>
    <section ref={root} data-unsaved-changes={Boolean(reason)} data-unsaved-busy={busy} className="issue-handler-confirm" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-copy`}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy && !blockUnsavedDismissal(root.current)) onCancel(); }
        if (event.key === 'Tab') {
          const items = [...root.current.querySelectorAll('button:not(:disabled), textarea:not(:disabled)')], first = items[0], last = items.at(-1);
          if (!first) { event.preventDefault(); return; }
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
      {action === 'INVITE' ? <UserPlus size={23} aria-hidden="true" /> : action === 'CLOSE' ? <CheckCircle2 size={23} aria-hidden="true" /> : <UserMinus size={23} aria-hidden="true" />}
      <h3 id={`${id}-title`}>{content[0]}</h3><p id={`${id}-copy`}>{content[1]}</p>
      {action !== 'INVITE' && <label className="issue-handler-reason">{action === 'CLOSE' ? 'Resolution note *' : 'Reason (optional)'}<textarea aria-label={action === 'CLOSE' ? 'Resolution note' : 'Reason (optional)'} required={action === 'CLOSE'} rows={4} maxLength={action === 'CLOSE' ? 2000 : 1000} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>}
      {error && <p className="issue-handler-error" role="alert"><AlertCircle size={16} aria-hidden="true" />{error}</p>}
      <div><button ref={cancel} type="button" className="dispute-secondary-button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button data-unsaved-save type="button" className="dispute-primary-button" disabled={busy || (action === 'CLOSE' && !reason.trim())} onClick={() => onConfirm(reason.trim())}>{busy ? 'Saving...' : content[2]}</button></div>
    </section>
  </ModalBackdrop>, container || document.body);
}
