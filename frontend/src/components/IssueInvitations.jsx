import { ArrowRight, Check, Mail, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { declineIssueCollaboration, getIssueInvitations, joinIssueCollaboration } from '../services/api.js';
import { getAccessToken } from '../services/tokenStorage.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { adminIssueCardTitle } from '../utils/adminDisputes.js';
import { formatMalaysiaDate, issueInvitations } from '../utils/disputes.js';
import { IssueTeamConfirmDialog } from './IssueTeamConfirmDialog.jsx';
import { Spinner } from './Spinner.jsx';

export function IssueInvitations({ onOpen, onChanged, refreshKey = 0 }) {
  const { user, token } = useAuth();
  const [revision, setRevision] = useState(0), [state, setState] = useState({ items: [], loading: true, error: '', pagination: {} });
  const [declining, setDeclining] = useState(null), [busy, setBusy] = useState(null), [actionError, setActionError] = useState('');
  const request = useRef(null), sending = useRef(false), generation = useRef(0);
  async function load(page = 1) {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setState(value => ({ ...value, loading: true, error: '' }));
    try {
      const result = await getIssueInvitations(page, { accessToken: token, signal: controller.signal });
      if (controller.signal.aborted || getAccessToken() !== token) return;
      setState(value => {
        const seen = new Set(page > 1 ? value.items.map(item => item.dispute_id) : []);
        return { items: [...(page > 1 ? value.items : []), ...(result.disputes || []).filter(item => !seen.has(item.dispute_id))], loading: false, error: '', pagination: result.pagination || {} };
      });
    } catch (error) { if (!controller.signal.aborted) setState(value => ({ ...value, loading: false, error: error.message || 'Invitations could not be loaded.' })); }
  }
  useEffect(() => {
    ++generation.current; void load();
    return () => { ++generation.current; request.current?.abort(); };
  }, [token, revision, refreshKey]);
  useEffect(() => {
    const socket = acquireRealtimeSocket(); let timer;
    const changed = () => { clearTimeout(timer); timer = setTimeout(() => setRevision(value => value + 1), 150); };
    socket.on('dispute:changed', changed);
    return () => { clearTimeout(timer); socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, []);
  async function respond(issue, accept, reason) {
    if (sending.current) return;
    sending.current = true; setBusy(issue.dispute_id); setActionError('');
    const current = generation.current;
    try {
      await (accept ? joinIssueCollaboration(issue.dispute_id) : declineIssueCollaboration(issue.dispute_id, reason));
      if (current !== generation.current || getAccessToken() !== token) return;
      setDeclining(null); setRevision(value => value + 1); onChanged?.();
    } catch (error) { if (current === generation.current) setActionError(error.message || 'Unable to respond. Please try again.'); }
    finally { sending.current = false; if (getAccessToken() === token) setBusy(null); }
  }
  if (!state.items.length && !state.loading && !state.error) return null;
  return <section className="issue-dashboard-invitations" aria-label="Issue invitations">
    <header><h2><Mail size={18} aria-hidden="true" />Invitations{state.pagination.total > 0 && <span>{state.pagination.total}</span>}</h2>{state.loading && <Spinner label="Loading invitations..." />}</header>
    {state.error && <p className="issue-handler-error" role="alert">{state.error}<button className="adm-link" type="button" onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} />Retry</button></p>}
    {actionError && !declining && <p className="issue-handler-error" role="alert">{actionError}</p>}
    <div className="issue-dashboard-invitation-list">{state.items.map(issue => {
      const invitation = issueInvitations(issue).find(person => person.user_id === user.user_id);
      return <article className="issue-dashboard-invitation" key={issue.dispute_id}>
        <button type="button" className="issue-invitation-open" onClick={() => onOpen(issue.dispute_id)}><strong>{adminIssueCardTitle(issue)}</strong><ArrowRight size={15} aria-hidden="true" /></button>
        <p>Invited {formatMalaysiaDate(invitation?.invited_at || issue.created_at)}</p>
        <div><button className="dispute-secondary-button" type="button" disabled={Boolean(busy)} onClick={() => { setActionError(''); setDeclining(issue); }}><X size={14} aria-hidden="true" />Decline</button>
          <button className="dispute-primary-button" type="button" disabled={Boolean(busy)} onClick={() => respond(issue, true)}><Check size={14} aria-hidden="true" />{busy === issue.dispute_id ? 'Saving...' : 'Accept'}</button></div>
      </article>;
    })}</div>
    {state.pagination.page < state.pagination.total_pages && <button className="adm-link" type="button" disabled={state.loading} onClick={() => load(Number(state.pagination.page) + 1)}>Load more invitations</button>}
    {declining && <IssueTeamConfirmDialog action="DECLINE" busy={Boolean(busy)} error={actionError} onCancel={() => { if (!busy) { setDeclining(null); setActionError(''); } }} onConfirm={reason => respond(declining, false, reason)} />}
  </section>;
}
