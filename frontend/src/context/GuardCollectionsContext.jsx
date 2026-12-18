import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Ban, CircleCheck, Clock3, ChevronDown, ChevronRight, ClipboardList, Minus, QrCode, RefreshCw, X } from 'lucide-react';
import { ToastCard } from '../components/ToastCard.jsx';
import { useAuth } from './AuthContext.jsx';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { getCollectionVerification, getGuardActiveCollections, requestCollectionAddition, scanGuardCollectionParcel } from '../services/api.js';
import { ACTIVE_VERIFICATION, COLLECTION_COMPLETED_EVENT, remainingSeconds } from '../utils/collectionVerification.js';
import { guardCollectionError, readGuardVerification } from '../utils/guardCollectionVerification.js';
import { createKeyboardScanner } from '../utils/keyboardScanner.js';
import { navigate } from '../utils/navigation.js';
import { parcelRoomLabel } from '../utils/parcelRooms.js';
import { GuardCollectionStatus } from '../components/GuardCollectionStatus.jsx';

const GuardCollectionsContext = createContext(null);
const SESSION_GROUPS = [
  { status: ACTIVE_VERIFICATION, label: 'In Progress', Icon: ClipboardList, tone: 'progress' },
  { status: 'COMPLETED', label: 'Completed', Icon: CircleCheck, tone: 'completed' },
  { status: 'EXPIRED', label: 'Expired', Icon: Clock3, tone: 'expired' },
  { status: 'CANCELLED', label: 'Cancelled', Icon: Ban, tone: 'cancelled' },
];

function CollectionSessionDock({ sessions, expandedId, onOpen, onDismiss, onClear, onNew, open, setOpen }) {
  const row = useRef(null), menu = useRef(null), trigger = useRef(null);
  const [capacity, setCapacity] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setCapacity(Math.max(1, Math.min(6, Math.floor((entry.contentRect.width - 180) / 180))));
    });
    observer.observe(row.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false);
    };
    const escape = event => {
      if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    menu.current?.focus({ preventScroll: true });
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  const recent = sessions.map((session, index) => ({ session, index }))
    .sort((a, b) => (Date.parse(b.session.created_at) || 0) - (Date.parse(a.session.created_at) || 0) || b.index - a.index)
    .map(({ session }) => session);
  const visible = recent.slice(0, capacity);
  const hidden = recent.slice(capacity);
  const choose = (id, fromMore = false) => { setOpen(false); onOpen(id, fromMore); };
  return <div className="guard-session-dock-controls">
    {open && hidden.length > 0 && <section ref={menu} className="guard-session-overflow" role="dialog" tabIndex={-1} aria-label="More sessions">
      <header><strong>More sessions</strong><button type="button" aria-label="Close more sessions" onClick={() => { setOpen(false); trigger.current?.focus(); }}><X size={17} /></button></header>
      {SESSION_GROUPS.map(({ status, label, Icon, tone }) => {
        const items = hidden.filter(session => session.status === status);
        if (!items.length) return null;
        return <section key={status} aria-label={label}>
          <header><span>{label} · {items.length}</span>{['COMPLETED', 'EXPIRED', 'CANCELLED'].includes(status) &&
            <button type="button" aria-label={`Clear ${label.toLowerCase()} sessions`} onClick={() => onClear(status, items.map(item => item.session_id))}>Clear</button>}</header>
          {items.map(session => <div className={`guard-session-overflow-row ${tone}`} key={session.session_id}>
            <button type="button" aria-expanded={session.session_id === expandedId} onClick={() => choose(session.session_id, true)}>
              <Icon size={17} aria-hidden="true" /><span><strong>{session.unit_reference}</strong><small>{label}</small></span><ChevronRight size={16} aria-hidden="true" />
            </button>
            {status !== ACTIVE_VERIFICATION && <button type="button" aria-label={`Dismiss collection ${session.unit_reference}`} onClick={() => onDismiss(session.session_id)}><X size={15} /></button>}
          </div>)}
        </section>;
      })}
    </section>}
    <div className="guard-collection-pills" ref={row}>
      {visible.map(session => {
        const { label, Icon, tone } = SESSION_GROUPS.find(group => group.status === session.status) || SESSION_GROUPS[0];
        return <div className={`guard-collection-pill ${tone}`} key={session.session_id}>
        <button type="button" aria-expanded={session.session_id === expandedId} onClick={() => choose(session.session_id)}>
          <Icon size={17} aria-hidden="true" /><span><strong>{session.unit_reference}</strong><small>{label}</small></span>
        </button>
        {session.status !== ACTIVE_VERIFICATION && <button type="button" className="guard-collection-pill-close" aria-label={`Close collection ${session.unit_reference}`}
          title="Close collection" onClick={() => onDismiss(session.session_id)}><X size={15} aria-hidden="true" /></button>}
        </div>;
      })}
      {!!hidden.length && <button ref={trigger} type="button" className="guard-more-collections" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(value => !value)}>+{hidden.length} more<ChevronDown size={16} aria-hidden="true" /></button>}
      <button className="guard-new-collection" type="button" aria-label="New collection" title="New collection" onClick={() => { setOpen(false); onNew(); }}><QrCode size={19} aria-hidden="true" /></button>
    </div>
  </div>;
}

function CollectionScanInput({ session, accept, refresh, canReceive }) {
  const [tracking, setTracking] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const busyRef = useRef(false), submitRef = useRef(null), input = useRef(null);
  const hadRequest = useRef(false);
  const active = session.status === ACTIVE_VERIFICATION && remainingSeconds(session.expires_at) > 0;
  useEffect(() => { if (active) input.current?.focus(); }, [active]);
  useEffect(() => {
    if (hadRequest.current && !session.pending_additions?.length) { setMessage('Parcel list updated by the resident.'); setMessageError(false); }
    hadRequest.current = Boolean(session.pending_additions?.length);
  }, [session.pending_additions?.length]);
  async function submit(value, parcelId) {
    if (!active || !canReceive() || busyRef.current || !value.trim()) return;
    busyRef.current = true; setBusy(true); setMessage(''); setMessageError(false); setCandidates([]);
    try {
      const response = await scanGuardCollectionParcel(session.session_id, value.trim(), parcelId);
      accept(response); setTracking('');
      setMessage(response.not_in_collection ? "This parcel isn't in this collection." : response.ambiguous ? 'Choose the courier for this parcel.' : response.already_scanned ? 'Already scanned.' : '');
      setMessageError(Boolean(response.not_in_collection));
      setCandidates(response.candidates || []);
    } catch (error) { setMessage(error.message || guardCollectionError(error)); setMessageError(true); void refresh(); }
    finally { busyRef.current = false; setBusy(false); }
  }
  submitRef.current = submit;
  useEffect(() => {
    if (!active) return;
    const scanner = createKeyboardScanner({ maxLength: 120 });
    const path = window.location.pathname;
    function onKey(event) {
      if (!canReceive() || window.location.pathname !== path || document.visibilityState === 'hidden' || !document.hasFocus()
        || event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable=true], dialog, [role=dialog]:not(.guard-collection-panel)')) { scanner.reset(); return; }
      const code = scanner.read(event, performance.now());
      if (code) { event.preventDefault(); event.stopPropagation(); void submitRef.current(code); }
    }
    function reset() { scanner.reset(); }
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', reset); document.addEventListener('visibilitychange', reset);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('blur', reset); document.removeEventListener('visibilitychange', reset); };
  }, [active, session.session_id]);
  async function invite(parcel) {
    if (busyRef.current || !window.confirm(`Ask the resident to add ${parcel.tracking_number} to this collection?`)) return;
    busyRef.current = true; setBusy(true);
    try { accept(await requestCollectionAddition(session.session_id, parcel)); setCandidates([]); setMessage('Waiting for the resident to approve this parcel.'); setMessageError(false); }
    catch (error) { setMessage(error.message); setMessageError(true); }
    finally { busyRef.current = false; setBusy(false); }
  }
  if (!active) return null;
  return <section className="guard-shared-scan" aria-label="Scan into this collection">
    <form onSubmit={event => { event.preventDefault(); void submit(tracking); }}>
      <label htmlFor="guard-shared-tracking">Scan or enter tracking number</label>
      <div><input ref={input} id="guard-shared-tracking" value={tracking} onChange={event => setTracking(event.target.value)}
        autoComplete="off" maxLength={120} disabled={busy} placeholder="Scan a parcel barcode" />
        <button type="submit" aria-busy={busy} disabled={busy || !tracking.trim()}>{'Verify'}</button></div>
    </form>
    {message && <p className={messageError ? 'collection-inline-error' : undefined} role={messageError ? 'alert' : 'status'}>{message}</p>}
    {candidates.map(parcel => <div className="guard-add-candidate" key={parcel.parcel_id}><span>{parcel.tracking_number} · {parcel.courier_name}</span>
      <button type="button" disabled={busy} onClick={() => parcel.selected ? submit(parcel.tracking_number, parcel.parcel_id) : invite(parcel)}>{parcel.selected ? 'Verify Parcel' : 'Add to Collection'}</button></div>)}
  </section>;
}

function GuardCollectionWorkspace({ guardId, children }) {
  const dock = useRef(null);
  const [sessions, setSessions] = useState([]), [expandedId, updateExpanded] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false), [fromMore, setFromMore] = useState(false);
  const expandedRef = useRef(null);
  const setExpandedId = useCallback(value => {
    const next = typeof value === 'function' ? value(expandedRef.current) : value;
    expandedRef.current = next; updateExpanded(next);
  }, []);
  useEffect(() => {
    if (!expandedId) return;
    function minimiseOutside(event) {
      if (!dock.current?.contains(event.target)) setExpandedId(null);
    }
    document.addEventListener('pointerdown', minimiseOutside);
    return () => document.removeEventListener('pointerdown', minimiseOutside);
  }, [expandedId, setExpandedId]);
  const [error, setError] = useState(''), [toast, setToast] = useState('');
  const sessionsRef = useRef([]), refreshRef = useRef(null), knownIds = useRef(null);
  const key = `parcel_nexus_guard_collections:${guardId}`;
  if (knownIds.current === null) {
    try { knownIds.current = JSON.parse(sessionStorage.getItem(key) || '[]').filter(id => /^[0-9a-f-]{36}$/i.test(id)); }
    catch { knownIds.current = []; }
  }
  const accept = useCallback(response => {
    const next = readGuardVerification(response, guardId);
    const prior = sessionsRef.current.find(item => item.session_id === next.session_id);
    if (prior?.status === ACTIVE_VERIFICATION && next.status === 'COMPLETED') {
      setToast(`Collection completed · ${next.unit_reference}`);
      window.dispatchEvent(new CustomEvent(COLLECTION_COMPLETED_EVENT, { detail: { session_id: next.session_id } }));
    }
    sessionsRef.current = [...sessionsRef.current.filter(item => item.session_id !== next.session_id), next];
    setSessions(sessionsRef.current);
    knownIds.current = [...new Set([...knownIds.current, next.session_id])];
    try { sessionStorage.setItem(key, JSON.stringify(knownIds.current)); } catch { /* Server discovery still recovers active sessions. */ }
    return next;
  }, [guardId, key]);
  useEffect(() => {
    let disposed = false, running = false, pending = false, stopped = false, timer, controller;
    async function refresh() {
      if (disposed || stopped || document.visibilityState === 'hidden') return;
      if (running) { pending = true; return; }
      running = true; pending = false; window.clearTimeout(timer); controller = new AbortController();
      try {
        const data = await getGuardActiveCollections({ signal: controller.signal });
        if (disposed) return;
        const active = data.verification_sessions || [];
        for (const session of active) accept({ verification_session: session });
        const absent = knownIds.current.filter(id => !active.some(item => item.session_id === id)
          && (!sessionsRef.current.find(item => item.session_id === id) || sessionsRef.current.find(item => item.session_id === id).status === ACTIVE_VERIFICATION));
        for (const id of absent) {
          try { const response = await getCollectionVerification(id, { signal: controller.signal }); if (!disposed) accept(response); }
          catch (failure) {
            if ([403, 404].includes(failure.status)) { knownIds.current = knownIds.current.filter(item => item !== id); sessionsRef.current = sessionsRef.current.filter(item => item.session_id !== id); setSessions([...sessionsRef.current]); }
            else throw failure;
          }
        }
        if (!disposed) setError('');
      } catch (failure) {
        if (!disposed && failure.name !== 'AbortError') {
          setError('Collection progress could not be refreshed.');
          if ([401, 403].includes(failure.status)) { stopped = true; setExpandedId(null); sessionsRef.current = []; setSessions([]); }
        }
      } finally {
        running = false;
        if (!disposed && !stopped) {
          if (pending) void refresh();
          else if (document.visibilityState !== 'hidden') timer = window.setTimeout(refresh, sessionsRef.current.some(item => item.status === ACTIVE_VERIFICATION) ? 3000 : 15000);
        }
      }
    }
    refreshRef.current = refresh;
    const socket = acquireRealtimeSocket();
    socket.on('collection:updated', refresh); socket.on('collection:completed', refresh); socket.on('connect', refresh);
    function visible() { if (document.visibilityState === 'hidden') window.clearTimeout(timer); else void refresh(); }
    function route() { setExpandedId(null); setMoreOpen(false); }
    document.addEventListener('visibilitychange', visible); window.addEventListener('popstate', route); window.addEventListener('focus', refresh);
    void refresh();
    return () => { disposed = true; controller?.abort(); window.clearTimeout(timer); refreshRef.current = null;
      socket.off('collection:updated', refresh); socket.off('collection:completed', refresh); socket.off('connect', refresh); releaseRealtimeSocket();
      document.removeEventListener('visibilitychange', visible); window.removeEventListener('popstate', route); window.removeEventListener('focus', refresh); };
  }, [accept]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 7000); return () => clearTimeout(timer); }, [toast]);
  const expanded = sessions.find(item => item.session_id === expandedId);
  const expandedTitle = expanded && [expanded.unit_reference, [...new Set(expanded.parcels.map(parcelRoomLabel))].join(', ')].filter(Boolean).join(' · ');
  function openSession(id, grouped = false) {
    if (window.location.pathname === '/verify-collection') navigate('/parcels');
    setFromMore(grouped);
    setExpandedId(current => current === id ? null : id);
  }
  function dismiss(id) {
    if (sessionsRef.current.find(item => item.session_id === id)?.status === ACTIVE_VERIFICATION) {
      return;
    }
    knownIds.current = knownIds.current.filter(item => item !== id);
    sessionsRef.current = sessionsRef.current.filter(item => item.session_id !== id); setSessions([...sessionsRef.current]);
    if (expandedRef.current === id) setExpandedId(null);
    try { sessionStorage.setItem(key, JSON.stringify(knownIds.current)); } catch { /* Storage is optional. */ }
  }
  function clearEnded(status, listedIds) {
    if (!['COMPLETED', 'EXPIRED', 'CANCELLED'].includes(status)) return;
    const listed = new Set(listedIds);
    const ids = new Set(sessionsRef.current.filter(item => item.status === status && listed.has(item.session_id)).map(item => item.session_id));
    knownIds.current = knownIds.current.filter(id => !ids.has(id));
    sessionsRef.current = sessionsRef.current.filter(item => !ids.has(item.session_id));
    setSessions([...sessionsRef.current]);
    if (ids.has(expandedRef.current)) setExpandedId(null);
    try { sessionStorage.setItem(key, JSON.stringify(knownIds.current)); } catch { /* Storage is optional. */ }
  }
  const value = { track(response) { const next = accept(response); setMoreOpen(false); setFromMore(false); setExpandedId(next.session_id); }, minimise() { setExpandedId(null); } };
  return <GuardCollectionsContext.Provider value={value}>{children}
    {!!sessions.length && <aside ref={dock} className="guard-collection-dock workspace-theme-surface" aria-label="Collection sessions">
      {expanded && <section className="guard-collection-panel" role="dialog" aria-modal="false" aria-labelledby="guard-collection-title">
        <header>{fromMore && <button className="guard-collection-back" type="button" aria-label="Back to more sessions" onClick={() => { setExpandedId(null); setMoreOpen(true); }}><ArrowLeft size={19} /></button>}
          <strong id="guard-collection-title">{expandedTitle}</strong><button type="button" onClick={() => setExpandedId(null)} title="Minimise collection" aria-label="Minimise collection"><Minus size={19} /></button></header>
        <div className="guard-collection-panel-body">
          {error && <p className="collection-inline-error" role="alert">{error}<button type="button" onClick={() => refreshRef.current?.()}><RefreshCw size={15} /> Retry</button></p>}
          <GuardCollectionStatus session={expanded}>
            <CollectionScanInput key={expanded.session_id} session={expanded} accept={accept} refresh={() => refreshRef.current?.()} canReceive={() => expandedRef.current === expanded.session_id} />
          </GuardCollectionStatus>
        </div>
      </section>}
      {error && !expanded && <button className="guard-collection-sync-error" type="button" onClick={() => refreshRef.current?.()}><RefreshCw size={15} />Progress offline · Retry</button>}
      <CollectionSessionDock sessions={sessions} expandedId={expandedId} onOpen={openSession} onDismiss={dismiss} onClear={clearEnded}
        open={moreOpen} setOpen={setMoreOpen}
        onNew={() => { setExpandedId(null); navigate('/verify-collection'); }} />
    </aside>}
    {toast && <ToastCard className="guard-collection-toast workspace-theme-surface" tone="success" message={toast} onClose={() => setToast('')} closeLabel="Dismiss collection notification" />}
  </GuardCollectionsContext.Provider>;
}

export function GuardCollectionsProvider({ children }) {
  const { user } = useAuth();
  if (user?.role !== 'GUARD') return children;
  return <GuardCollectionWorkspace key={user.user_id} guardId={user.user_id}>{children}</GuardCollectionWorkspace>;
}
export function useGuardCollections() { return useContext(GuardCollectionsContext); }
