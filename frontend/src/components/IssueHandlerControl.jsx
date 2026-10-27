import { Check, ChevronDown, Plus, Search, UsersRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { getIssueCollaborationStaff, inviteIssueCollaborator, leaveIssue } from '../services/api.js';
import { getAccessToken } from '../services/tokenStorage.js';
import { StaffAvatar } from './StaffAvatar.jsx';
import { formatMalaysiaDate, issueHandlers } from '../utils/disputes.js';
import { IssueTeamConfirmDialog } from './IssueTeamConfirmDialog.jsx';
import { Spinner } from './Spinner.jsx';

export function IssueHandlerControl({ dispute, onUpdated, disabled }) {
  const { user, token } = useAuth();
  const id = useId(), root = useRef(null), trigger = useRef(null), inFlight = useRef(false), alive = useRef(true);
  const [open, setOpen] = useState(false), [search, setSearch] = useState(''), [view, setView] = useState(null);
  const [staff, setStaff] = useState([]), [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [retry, setRetry] = useState(0), [confirm, setConfirm] = useState(null), [sending, setSending] = useState(false);
  const handlers = issueHandlers(dispute);
  const investigator = handlers.find(person => person.is_investigation_admin || person.user_id === dispute.investigation_admin_user_id);
  const reviewTeam = handlers.filter(person => person.user_id !== investigator?.user_id || person.is_primary || person.user_id === dispute.primary_handler_user_id);
  const occupied = handlers.length, full = occupied >= 5, closed = dispute.status === 'RESOLVED';
  const handling = handlers.some(person => person.user_id === user.user_id);
  const canAdd = handling && !closed && dispute.status !== 'OPEN' && !full;
  const excluded = new Set([user.user_id, ...handlers.map(person => person.user_id)]);
  const rows = staff.filter(person => (user.role === 'ADMIN' || person.role === 'GUARD') && !excluded.has(person.user_id) && `${person.name} ${person.role}`.toLowerCase().includes(search.toLowerCase()));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!open || !canAdd) return;
    const controller = new AbortController(); setLoading(true); setError('');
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
      } catch (requestError) { if (!controller.signal.aborted) setError(requestError.message || 'Staff could not be loaded.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [open, canAdd, retry, token]);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  function choose(action, person) { setOpen(false); setError(''); setConfirm({ action, person }); }
  async function perform(action, person, reason) {
    if (inFlight.current) return;
    inFlight.current = true; setSending(true); setError('');
    try {
      const request = {
        INVITE: () => inviteIssueCollaborator(dispute.dispute_id, person.user_id, { accessToken: token }),
        LEAVE: () => leaveIssue(dispute.dispute_id, reason)
      }[action];
      const result = await request();
      if (!alive.current || getAccessToken() !== token) return;
      onUpdated(result); setConfirm(null); setOpen(false);
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    } catch (requestError) { if (alive.current) setError(requestError.message || 'Unable to update the handling team. Please try again.'); }
    finally { inFlight.current = false; if (alive.current) setSending(false); }
  }
  const names = reviewTeam.map(person => person.name || person.role).join(' · ');
  return <div ref={root} className="admin-issue-detail-assignment issue-handler-control" role="group" aria-label="Issue handlers"
    onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    }}>
    <button ref={trigger} type="button" className="issue-handler-trigger" aria-label="Manage issue handlers" aria-expanded={open} aria-controls={open ? `${id}-handlers` : undefined}
      disabled={disabled || sending} onClick={() => { setOpen(value => !value); setError(''); }}>
      <strong className="admin-issue-handler-label">Handled by</strong>
      {reviewTeam.length ? <><span className="issue-handler-avatars" aria-hidden="true">{reviewTeam.slice(0, 3).map(person => <i key={person.user_id}><StaffAvatar person={person} /></i>)}{reviewTeam.length > 3 && <i>+{reviewTeam.length - 3}</i>}</span>
        <span className="issue-handler-names" title={names}>{names}</span></> : <span className="admin-issue-detail-unassigned">Unassigned</span>}
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    {investigator && <span className="issue-investigation-owner"><strong>Responsible admin</strong><i aria-hidden="true"><StaffAvatar person={investigator} /></i><span>{investigator.name}</span></span>}
    <button type="button" className="issue-handler-add" aria-label="Add issue handlers" title={closed ? 'Closed issues cannot be changed' : !handling ? 'Only handlers can add people' : full ? 'All 5 handler slots are occupied' : 'Add issue handlers'}
      disabled={disabled || sending || !canAdd} onClick={() => { setOpen(true); setError(''); }}><Plus size={17} aria-hidden="true" /></button>
    {error && !confirm && !open && <span className="issue-handler-inline-error" role="alert">{error}</span>}
    {open && <section id={`${id}-handlers`} className="issue-handler-popover" aria-label="Manage handling team">
      <h3><UsersRound size={14} aria-hidden="true" />Handlers <span className="issue-handler-slot-count">{occupied}/5 occupied</span></h3>
      {handlers.length ? <ul className="issue-handler-people">{handlers.map(person => <li className="admin-issue-detail-person" key={person.user_id}>
        <button type="button" aria-label={person.user_id === user.user_id && !closed ? 'Leave Issue' : `View handler ${person.name}`} onClick={() => person.user_id === user.user_id && !closed ? choose('LEAVE', person) : setView(view === person.user_id ? null : person.user_id)}>
          <i aria-hidden="true"><StaffAvatar person={person} /></i><span>{person.name || person.role}<small>{person.role === 'GUARD' ? 'Guard' : 'Admin'}{person.user_id === investigator?.user_id ? ' · Responsible admin' : ''}</small></span><span className="issue-handler-state"><Check size={13} aria-hidden="true" />Handling</span>
        </button>
        {view === person.user_id && <p className="issue-handler-view">Joined {formatMalaysiaDate(person.joined_at, { hour: '2-digit', minute: '2-digit' })}</p>}
      </li>)}</ul> : <p className="issue-handler-empty">No one is handling this issue yet.</p>}
      {canAdd && <div className="issue-handler-invite-list"><h3>Add a handler</h3>
        <label className="issue-handler-search"><Search size={15} aria-hidden="true" /><input aria-label="Find staff to add" type="search" placeholder="Search name or role" value={search} onChange={event => setSearch(event.target.value)} /></label>
        {loading ? <Spinner label="Loading staff..." /> : error ? <p className="issue-handler-error" role="alert">{error}<button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>
          : rows.length ? <ul className="issue-handler-people">{rows.map(person => <li key={person.user_id}><button type="button" aria-label={`Add ${person.name}`} onClick={() => choose('INVITE', person)}>
            <i aria-hidden="true"><StaffAvatar person={person} /></i><span>{person.name}<small>{person.role === 'GUARD' ? 'Guard' : 'Admin'} · Available</small></span><Plus size={16} aria-hidden="true" />
          </button></li>)}</ul> : <p className="issue-handler-empty">{search ? 'No matching staff.' : 'No other staff available.'}</p>}
      </div>}
      {full && <p className="issue-handler-empty">All 5 handler slots are occupied.</p>}
    </section>}
    {confirm && <IssueTeamConfirmDialog action={confirm.action} person={confirm.person} container={root.current.closest('[role="dialog"]')} busy={sending} error={error}
      onCancel={() => { if (!inFlight.current) { setConfirm(null); setError(''); trigger.current?.focus(); } }}
      onConfirm={reason => perform(confirm.action, confirm.person, reason)} />}
  </div>;
}
