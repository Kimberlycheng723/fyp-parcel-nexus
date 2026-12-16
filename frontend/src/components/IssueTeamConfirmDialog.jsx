import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ModalBackdrop } from './ModalBackdrop.jsx';
import { ParcelFilterDropdown } from './ParcelFilterDropdown.jsx';
import { IssueStaffFilterOption } from './IssueStaffFilterOption.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';

export function IssueTeamConfirmDialog({ action, person, container, busy, error, handover, successors = [], loadingSuccessors, successorError, onRetrySuccessors, onCancel, onConfirm }) {
  const id = useId(), root = useRef(null), cancel = useRef(null);
  const [reason, setReason] = useState('');
  const [successorId, setSuccessorId] = useState('');
  const validSuccessor = handover && !loadingSuccessors && !successorError && successors.some(staff => staff.user_id === successorId);
  const investigation = handover === 'investigation';
  const content = {
    INVITE: [`Add ${person?.name} as a handler?`, 'They will be assigned to this issue immediately and receive a notification.', 'Add Handler'],
    LEAVE: ['Leave this issue?', 'You will be removed as a handler for this issue.', 'Leave Issue'],
    CANCEL: [`Cancel the invitation for ${person?.name}?`, 'This will release their reserved handler slot.', 'Cancel invitation'],
    DECLINE: ['Decline this invitation?', 'You will not be added as a handler. Your reserved slot will be released.', 'Decline invitation'],
    CLOSE: ['Close issue?', 'Explain how the issue was resolved. This note will be shared with the resident.', 'Close Issue']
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
    <section ref={root} data-unsaved-changes={Boolean(reason)} data-unsaved-busy={busy} className="issue-handler-confirm issue-status-confirm" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-copy`}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy && !blockUnsavedDismissal(root.current)) onCancel(); }
        if (event.key === 'Tab') {
          const items = [...root.current.querySelectorAll('button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled)')], first = items[0], last = items.at(-1);
          if (!first) { event.preventDefault(); return; }
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
      <h3 id={`${id}-title`}>{content[0]}</h3><p id={`${id}-copy`}>{investigation
        ? 'Choose another admin to take over the investigation before you leave.'
        : handover ? "You're the only handler. Choose another guard or admin to take over the issue before you leave." : content[1]}</p>
      {handover && <fieldset className="issue-handler-reason issue-handover-assignment">
        <legend>Hand over to</legend>
        <ParcelFilterDropdown id={`${id}-successor`} className="issue-handover-select" label="" ariaLabel="Hand over to"
          placeholder={loadingSuccessors ? 'Loading staff...' : investigation ? 'Select an admin' : 'Select a guard or admin'}
          value={successorId} onChange={setSuccessorId} disabled={busy || loadingSuccessors || Boolean(successorError) || !successors.length}
          search={{ label: 'Search name' }}
          options={successors.map(person => ({ value: person.user_id, label: person.name, person, searchText: person.role === 'ADMIN' ? 'Admin' : 'Guard' }))}
          renderOption={option => <IssueStaffFilterOption {...option} />} />
        {successorError ? <span role="alert">{successorError} <button type="button" onClick={onRetrySuccessors}>Retry</button></span>
          : !loadingSuccessors && !successors.length && <small>{investigation ? 'No other active admins are available.' : 'No other active staff are available.'}</small>}
      </fieldset>}
      {action !== 'INVITE' && <label className="issue-handler-reason">
        {action === 'CLOSE' ? <span>Resolution note <span className="issue-handler-required" aria-hidden="true">*</span></span> : 'Reason (optional)'}
        <textarea aria-label={action === 'CLOSE' ? 'Resolution note' : 'Reason (optional)'} placeholder={action === 'CLOSE' ? 'Describe how the issue was resolved\u2026' : undefined}
          required={action === 'CLOSE'} rows={4} maxLength={action === 'CLOSE' ? 2000 : 1000} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
      </label>}
      {error && <p className="issue-handler-error" role="alert">{error}</p>}
      <div><button ref={cancel} type="button" className="dispute-secondary-button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button data-unsaved-save type="button" className="dispute-primary-button" aria-busy={busy} disabled={busy || (handover && !validSuccessor) || (action === 'CLOSE' && !reason.trim())} onClick={() => onConfirm(reason.trim(), handover ? successorId : undefined)}>{content[2]}</button></div>
    </section>
  </ModalBackdrop>, container || document.body);
}
