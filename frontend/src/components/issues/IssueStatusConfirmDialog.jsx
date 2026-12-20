import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ModalBackdrop } from '../common/ModalBackdrop.jsx';
import { ParcelFilterDropdown } from '../common/ParcelFilterDropdown.jsx';
import { StaffAvatar } from '../common/StaffAvatar.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getIssueCollaborationStaff } from '../../services/api.js';
import { disputeStatusLabel } from '../../utils/disputes.js';

export function IssueStatusConfirmDialog({ option, container, busy, error, onCancel, onConfirm }) {
  const { user, token } = useAuth();
  const id = useId(), root = useRef(null), cancel = useRef(null);
  const [assignment, setAssignment] = useState('SELF'), [guardId, setGuardId] = useState('');
  const [guards, setGuards] = useState([]), [loading, setLoading] = useState(false), [loadError, setLoadError] = useState(''), [retry, setRetry] = useState(0);
  const chooseGuard = user.role === 'ADMIN' && option.status === 'IN_REVIEW_GUARD';
  useEffect(() => {
    const previous = document.activeElement;
    cancel.current?.focus();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    if (!chooseGuard) return;
    const controller = new AbortController();
    setLoading(true); setLoadError('');
    (async () => {
      try {
        const people = []; let page = 1, pages = 1;
        do {
          const result = await getIssueCollaborationStaff(page, { accessToken: token, signal: controller.signal });
          people.push(...(result.staff || []).filter(person => person.role === 'GUARD'));
          pages = Number(result.pagination?.total_pages) || 0; page++;
        } while (page <= pages && !controller.signal.aborted);
        if (!controller.signal.aborted) setGuards(people);
      } catch (requestError) { if (!controller.signal.aborted) setLoadError(requestError.message || 'Guards could not be loaded.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [chooseGuard, token, retry]);
  const statusLabel = disputeStatusLabel(option.status);
  const escalating = option.status === 'ESCALATED';
  const copy = option.status === 'IN_REVIEW_GUARD' ? (chooseGuard
    ? `This issue will move to ${statusLabel}, and the selected handler will be assigned to it.`
    : `This issue will move to ${statusLabel}. You will be assigned as the handler.`)
    : escalating ? 'This issue will be escalated to the admin team for further attention. Existing handlers will remain assigned.'
      : `You will be assigned as the responsible admin, and the issue will move to ${statusLabel}.`;
  return createPortal(<ModalBackdrop className="issue-handler-confirm-backdrop workspace-theme-surface" onClose={onCancel} disabled={busy}>
    <section ref={root} className="issue-handler-confirm issue-status-confirm" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-copy`}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy) onCancel(); }
        if (event.key === 'Tab') {
          const items = [...root.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
          const first = items[0], last = items.at(-1);
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      }}>
      <h3 id={`${id}-title`}>{option.label[0] + option.label.slice(1).toLowerCase()}?</h3>
      <p id={`${id}-copy`}>{copy} {option.status === 'IN_REVIEW_GUARD' ? 'This status change cannot be undone.' : 'This action cannot be undone.'}</p>
      {chooseGuard && <fieldset className="issue-review-assignment" disabled={busy}>
        <legend>Assign handler</legend>
        <label><input type="radio" name={`${id}-assignment`} checked={assignment === 'SELF'} onChange={() => setAssignment('SELF')} />Assign to myself</label>
        <label><input type="radio" name={`${id}-assignment`} checked={assignment === 'GUARD'} onChange={() => setAssignment('GUARD')} />Assign to a guard</label>
        {assignment === 'GUARD' && <>
          <ParcelFilterDropdown id={`${id}-guard`} className="issue-review-guard-select" label="" ariaLabel="Guard to review"
            value={guardId} onChange={setGuardId} disabled={busy || loading || Boolean(loadError) || !guards.length}
            placeholder={loading ? 'Loading guards...' : 'Select a guard'}
            options={guards.map(person => ({ value: person.user_id, label: person.name, person }))}
            search={{ label: 'Search name' }} renderOption={({ label, person }) => <>
              {person && <i className="issue-filter-staff-avatar" aria-hidden="true"><StaffAvatar person={person} /></i>}
              <span>{label}</span>
            </>} />
          {!loading && !loadError && !guards.length && <small>No active guards are available.</small>}
        </>}
        {loadError && assignment === 'GUARD' && <p role="alert">{loadError}<button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
      </fieldset>}
      {error && <p className="issue-handler-error" role="alert">{error}</p>}
      <div><button ref={cancel} type="button" className="dispute-secondary-button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="dispute-primary-button" aria-busy={busy} disabled={busy || (chooseGuard && assignment === 'GUARD' && (!guardId || loading || Boolean(loadError)))}
          onClick={() => onConfirm(option.status === 'IN_REVIEW_GUARD' ? { handler_user_id: assignment === 'GUARD' ? guardId : user.user_id } : {})}>
          {option.label}
        </button></div>
      <span className="sr-only">New status: {disputeStatusLabel(option.status)}</span>
    </section>
  </ModalBackdrop>, container || document.body);
}
