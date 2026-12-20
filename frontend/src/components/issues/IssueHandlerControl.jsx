import { Check, ChevronDown, Plus, Search, UserMinus, UsersRound } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { assignIssueToSelf, getIssueCollaborationStaff, inviteIssueCollaborator, leaveIssue } from '../../services/api.js';
import { getAccessToken } from '../../services/tokenStorage.js';
import { StaffAvatar } from '../common/StaffAvatar.jsx';
import { formatMalaysiaDate, issueHandlers } from '../../utils/disputes.js';
import { IssueTeamConfirmDialog } from './IssueTeamConfirmDialog.jsx';
import { Spinner } from '../common/Spinner.jsx';

const VISIBLE_HANDLER_RESULTS = 5;

export function IssueHandlerControl({ dispute, onUpdated, disabled }) {
  const { user, token } = useAuth();
  const id = useId(), root = useRef(null), trigger = useRef(null), inFlight = useRef(false), alive = useRef(true);
  const [open, setOpen] = useState(false), [search, setSearch] = useState(''), [view, setView] = useState(null);
  const [staff, setStaff] = useState([]), [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [staffError, setStaffError] = useState('');
  const [retry, setRetry] = useState(0), [confirm, setConfirm] = useState(null), [sending, setSending] = useState(false);
  const results = useRef(null);
  const handlers = issueHandlers(dispute);
  const investigator = handlers.find(person => person.is_investigation_admin || person.user_id === dispute.investigation_admin_user_id);
  const orderedHandlers = investigator ? [investigator, ...handlers.filter(person => person.user_id !== investigator.user_id)] : handlers;
  const ownHandler = handlers.find(person => person.user_id === user.user_id);
  const panelHandlers = ownHandler ? [ownHandler, ...orderedHandlers.filter(person => person !== ownHandler)] : orderedHandlers;
  const investigationHandover = dispute.status === 'IN_REVIEW_ADMIN' && ownHandler && user.role === 'ADMIN'
    && (investigator?.user_id === user.user_id || !handlers.some(person => person.role === 'ADMIN' && person !== ownHandler));
  const teamHandover = ['IN_REVIEW_GUARD', 'ESCALATED'].includes(dispute.status) && handlers.length === 1 && ownHandler;
  const handover = confirm?.action === 'LEAVE' && (investigationHandover ? 'investigation' : teamHandover ? 'team' : null);
  const successors = staff.filter(person => person.user_id !== user.user_id && (!investigationHandover || person.role === 'ADMIN'));
  if (dispute.status === 'ESCALATED') successors.sort((a, b) => Number(b.role === 'ADMIN') - Number(a.role === 'ADMIN'));
  const occupied = handlers.length, full = occupied >= 5, closed = dispute.status === 'RESOLVED';
  const canAdd = (ownHandler || user.role === 'ADMIN') && !closed && dispute.status !== 'OPEN' && !full;
  const canAssignSelf = !ownHandler && !full && ((dispute.status === 'IN_REVIEW_GUARD' && (user.role === 'ADMIN' || !occupied))
    || (dispute.status === 'IN_REVIEW_ADMIN' && user.role === 'ADMIN'));
  const excluded = new Set([user.user_id, ...handlers.map(person => person.user_id)]);
  const ownName = user.name || [user.first_name, user.last_name].filter(Boolean).join(' ');
  const otherCandidates = canAdd && !loading && !staffError ? staff.filter(person => !excluded.has(person.user_id)
    && (user.role !== 'GUARD' || person.role === 'GUARD')) : [];
  const rows = (canAssignSelf ? [{ ...user, name: ownName || 'You' }, ...otherCandidates] : otherCandidates)
    .filter(person => `${person.name} ${person.role}`.toLowerCase().includes(search.trim().toLowerCase()));
  useLayoutEffect(() => {
    const list = results.current;
    if (!list || rows.length <= VISIBLE_HANDLER_RESULTS) return;
    const visibleRows = Array.from(list.children).slice(0, VISIBLE_HANDLER_RESULTS);
    const resize = () => {
      const height = visibleRows.reduce((total, row) => total + row.getBoundingClientRect().height, 0);
      list.style.setProperty('--handler-results-limit', `${Math.ceil(height)}px`);
    };
    resize();
    const observer = new ResizeObserver(resize);
    visibleRows.forEach(row => observer.observe(row));
    return () => {
      observer.disconnect();
      list.style.removeProperty('--handler-results-limit');
    };
  }, [rows]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const needsStaff = (open && canAdd) || Boolean(handover);
  useEffect(() => {
    if (!needsStaff) return;
    const controller = new AbortController(); setLoading(true); setStaffError('');
    (async () => {
      try {
        const people = new Map(); let page = 1, pages = 1;
        do {
          const data = await getIssueCollaborationStaff(page, { accessToken: token, signal: controller.signal });
          if (controller.signal.aborted) return;
          (data.staff || []).filter(person => ['ADMIN', 'GUARD'].includes(person.role)).forEach(person => people.set(person.user_id, person));
          pages = Number(data.pagination?.total_pages) || 0; page++;
        } while (page <= pages);
        setStaff([...people.values()]);
      } catch (requestError) { if (!controller.signal.aborted) setStaffError(requestError.message || 'Staff could not be loaded.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [needsStaff, retry, token]);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  function choose(action, person) { setOpen(false); setError(''); setConfirm({ action, person }); }
  async function perform(action, person, reason, successorId) {
    if (inFlight.current) return;
    inFlight.current = true; setSending(true); setError('');
    try {
      const request = {
        ASSIGN: () => assignIssueToSelf(dispute.dispute_id, { accessToken: token }),
        INVITE: () => inviteIssueCollaborator(dispute.dispute_id, person.user_id, { accessToken: token }),
        LEAVE: () => leaveIssue(dispute.dispute_id, reason, successorId)
      }[action];
      const result = await request();
      if (!alive.current || getAccessToken() !== token) return;
      onUpdated(result); setConfirm(null); setOpen(false);
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    } catch (requestError) { if (alive.current) setError(requestError.message || 'Unable to update the handling team. Please try again.'); }
    finally { inFlight.current = false; if (alive.current) setSending(false); }
  }
  const names = orderedHandlers.map(person => person.name || person.role).join(' · ');
  if (dispute.status === 'OPEN' && !occupied) return <div className="admin-issue-detail-assignment issue-handler-unassigned">
    <strong className="admin-issue-handler-label">Handled by:</strong><span className="admin-issue-detail-unassigned">Unassigned</span>
  </div>;
  return <div ref={root} className="admin-issue-detail-assignment issue-handler-control" role="group" aria-label="Issue handlers"
    onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    }}>
    <button ref={trigger} type="button" className="issue-handler-trigger" aria-label="Manage issue handlers" title={names || undefined} aria-expanded={open} aria-controls={open ? `${id}-handlers` : undefined}
      disabled={disabled || sending} onClick={() => { setOpen(value => !value); setError(''); }}>
      <strong className="admin-issue-handler-label">Handled by:</strong>
      {orderedHandlers.length ? <span className="issue-handler-avatars" aria-hidden="true">{orderedHandlers.map(person => <i key={person.user_id}><StaffAvatar person={person} /></i>)}</span>
        : <span className="admin-issue-detail-unassigned">Unassigned</span>}
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    {error && !confirm && !open && <span className="issue-handler-inline-error" role="alert">{error}</span>}
    {open && <section id={`${id}-handlers`} className="issue-handler-popover" aria-label="Manage handling team">
      <h3><UsersRound size={14} aria-hidden="true" />Handlers <span className="issue-handler-slot-count">{occupied}/5 occupied</span></h3>
      {panelHandlers.length ? <ul className="issue-handler-people">{panelHandlers.map(person => <li className={`admin-issue-detail-person${person === ownHandler && !closed ? ' issue-handler-own-row' : ''}`} key={person.user_id}>
        {person === ownHandler && !closed ? <>
          <i aria-hidden="true"><StaffAvatar person={person} /></i><span>{person.name || person.role} <span>(You)</span><small>{person.role === 'GUARD' ? 'Guard' : 'Admin'}</small></span>
          <div className="issue-handler-own-action">
            <span className="issue-handler-state" aria-hidden="true"><Check size={13} />Assigned</span>
            <button className="issue-handler-leave" type="button" onClick={() => choose('LEAVE', person)}><UserMinus size={13} aria-hidden="true" />Leave</button>
          </div>
        </> : <button type="button" aria-label={`View handler ${person.name}`} aria-expanded={view === person.user_id} onClick={() => setView(view === person.user_id ? null : person.user_id)}>
          <i aria-hidden="true"><StaffAvatar person={person} /></i>
          <span>{person.name || person.role}{person === ownHandler && <span> (You)</span>}
            <small>{person.role === 'GUARD' ? 'Guard' : 'Admin'}</small>
            {view === person.user_id && <small>Joined {formatMalaysiaDate(person.joined_at, { hour: '2-digit', minute: '2-digit' })}</small>}
          </span>
          <span className="issue-handler-state"><Check size={13} aria-hidden="true" />Assigned</span>
        </button>}
      </li>)}</ul> : <p className="issue-handler-empty">No one is handling this issue yet.</p>}
      {(canAdd || canAssignSelf) && <div className="issue-handler-invite-list"><h3>Add Handler</h3>
        <label className="filter-menu-search issue-handler-search"><Search size={14} aria-hidden="true" /><input aria-label="Find staff to add" type="search" placeholder="Search name" value={search} onChange={event => setSearch(event.target.value)} /></label>
        {rows.length > 0 && <ul ref={results} className="issue-handler-people issue-handler-results" aria-label="Available handlers">{rows.map(person => {
          const isSelf = person.user_id === user.user_id;
          return <li key={person.user_id}><button type="button" aria-label={`Add ${person.name}${isSelf ? ' (You)' : ''}`} disabled={disabled || sending} onClick={() => {
            if (isSelf) { setOpen(false); void perform('ASSIGN'); }
            else choose('INVITE', person);
          }}>
              <i aria-hidden="true"><StaffAvatar person={person} /></i><span>{person.name}{isSelf && <span> (You)</span>}<small>{person.role === 'GUARD' ? 'Guard' : 'Admin'}</small></span>
              <Plus size={16} aria-hidden="true" />
            </button></li>;
        })}</ul>}
        {canAdd && loading ? <Spinner label="Loading staff..." /> : canAdd && staffError ? <p className="issue-handler-error" role="alert">{staffError}<button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>
          : !rows.length && <p className="issue-handler-empty">{search ? 'No matching staff.' : 'No other staff available.'}</p>}
      </div>}
    </section>}
    {confirm && <IssueTeamConfirmDialog action={confirm.action} person={confirm.person} container={root.current.closest('[role="dialog"]')} busy={sending} error={error}
      handover={handover} successors={successors} loadingSuccessors={loading} successorError={staffError} onRetrySuccessors={() => setRetry(value => value + 1)}
      onCancel={() => { if (!inFlight.current) { setConfirm(null); setError(''); trigger.current?.focus(); } }}
      onConfirm={(reason, successorId) => perform(confirm.action, confirm.person, reason, successorId)} />}
  </div>;
}
