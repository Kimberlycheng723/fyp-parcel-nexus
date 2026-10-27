import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Check, ChevronUp, Minus, QrCode, RefreshCw, X } from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { getCollectionVerification, getGuardActiveCollections, requestCollectionAddition, scanGuardCollectionParcel } from '../services/api.js';
import { ACTIVE_VERIFICATION, remainingSeconds } from '../utils/collectionVerification.js';
import { guardCollectionError, readGuardVerification } from '../utils/guardCollectionVerification.js';
import { createKeyboardScanner } from '../utils/keyboardScanner.js';
import { navigate } from '../utils/navigation.js';
import { GuardCollectionStatus } from '../components/GuardCollectionStatus.jsx';

const GuardCollectionsContext = createContext(null);

function CollectionScanInput({ session, accept, refresh, canReceive }) {
  const [tracking, setTracking] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [candidates, setCandidates] = useState([]);
  const busyRef = useRef(false), submitRef = useRef(null), input = useRef(null);
  const hadRequest = useRef(false);
  const active = session.status === ACTIVE_VERIFICATION && remainingSeconds(session.expires_at) > 0;
  useEffect(() => { if (active) input.current?.focus(); }, [active]);
  useEffect(() => {
    if (hadRequest.current && !session.pending_additions?.length) setMessage('Parcel list updated by the resident.');
    hadRequest.current = Boolean(session.pending_additions?.length);
  }, [session.pending_additions?.length]);
  async function submit(value, parcelId) {
    if (!active || !canReceive() || busyRef.current || !value.trim()) return;
    busyRef.current = true; setBusy(true); setMessage(''); setCandidates([]);
    try {
      const response = await scanGuardCollectionParcel(session.session_id, value.trim(), parcelId);
      accept(response); setTracking('');
      setMessage(response.not_in_collection ? "This parcel isn't in this collection." : response.ambiguous ? 'Choose the courier for this parcel.' : response.already_scanned ? 'Already scanned.' : 'Barcode verified. The resident can now take its photo.');
      setCandidates(response.candidates || []);
    } catch (error) { setMessage(error.message || guardCollectionError(error)); void refresh(); }
    finally { busyRef.current = false; setBusy(false); }
  }
  submitRef.current = submit;
  useEffect(() => {
    if (!active) return;
    const scanner = createKeyboardScanner({ maxLength: 120 });
    const path = window.location.pathname;
    function onKey(event) {
      if (!canReceive() || window.location.pathname !== path || document.visibilityState === 'hidden' || !document.hasFocus()
        || event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable=true], [role=dialog]:not(.guard-collection-panel)')) { scanner.reset(); return; }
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
    try { accept(await requestCollectionAddition(session.session_id, parcel)); setCandidates([]); setMessage('Waiting for the resident to approve this parcel.'); }
    catch (error) { setMessage(error.message); }
    finally { busyRef.current = false; setBusy(false); }
  }
  if (!active) return null;
  return <section className="guard-shared-scan" aria-label="Scan into this collection">
    <form onSubmit={event => { event.preventDefault(); void submit(tracking); }}>
      <label htmlFor="guard-shared-tracking">Scan or enter tracking number</label>
      <div><input ref={input} id="guard-shared-tracking" value={tracking} onChange={event => setTracking(event.target.value)}
        autoComplete="off" maxLength={120} disabled={busy} placeholder="Scan a parcel barcode" />
        <button type="submit" disabled={busy || !tracking.trim()}>{busy ? 'Checking...' : 'Verify'}</button></div>
    </form>
    {message && <p role="status">{message}</p>}
    {candidates.map(parcel => <div className="guard-add-candidate" key={parcel.parcel_id}><span>{parcel.tracking_number} · {parcel.courier_name}</span>
      <button type="button" disabled={busy} onClick={() => parcel.selected ? submit(parcel.tracking_number, parcel.parcel_id) : invite(parcel)}>{parcel.selected ? 'Verify parcel' : 'Add to collection'}</button></div>)}
  </section>;
}

function GuardCollectionWorkspace({ guardId, children }) {
  const [sessions, setSessions] = useState([]), [expandedId, updateExpanded] = useState(null);
  const expandedRef = useRef(null);
  const setExpandedId = useCallback(value => {
    const next = typeof value === 'function' ? value(expandedRef.current) : value;
    expandedRef.current = next; updateExpanded(next);
  }, []);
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
    if (prior?.status === ACTIVE_VERIFICATION && next.status === 'COMPLETED') setToast(`Collection completed · ${next.unit_reference}`);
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
    function route() { setExpandedId(null); }
    document.addEventListener('visibilitychange', visible); window.addEventListener('popstate', route); window.addEventListener('focus', refresh);
    void refresh();
    return () => { disposed = true; controller?.abort(); window.clearTimeout(timer); refreshRef.current = null;
      socket.off('collection:updated', refresh); socket.off('collection:completed', refresh); socket.off('connect', refresh); releaseRealtimeSocket();
      document.removeEventListener('visibilitychange', visible); window.removeEventListener('popstate', route); window.removeEventListener('focus', refresh); };
  }, [accept]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 7000); return () => clearTimeout(timer); }, [toast]);
  const expanded = sessions.find(item => item.session_id === expandedId);
  function openSession(id) {
    if (window.location.pathname === '/verify-collection') navigate('/parcels');
    setExpandedId(current => current === id ? null : id);
  }
  function dismiss(id) {
    knownIds.current = knownIds.current.filter(item => item !== id);
    sessionsRef.current = sessionsRef.current.filter(item => item.session_id !== id); setSessions([...sessionsRef.current]);
    try { sessionStorage.setItem(key, JSON.stringify(knownIds.current)); } catch { /* Storage is optional. */ }
  }
  const value = { track(response) { const next = accept(response); setExpandedId(next.session_id); }, minimise() { setExpandedId(null); } };
  return <GuardCollectionsContext.Provider value={value}>{children}
    {!!sessions.length && <aside className="guard-collection-dock workspace-theme-surface" aria-label="Collection sessions">
      {expanded && <section className="guard-collection-panel" role="dialog" aria-modal="false" aria-label={`Collection for ${expanded.unit_reference}`}>
        <header><strong>Collection · {expanded.unit_reference}</strong><button type="button" onClick={() => setExpandedId(null)} title="Minimise collection" aria-label="Minimise collection"><Minus size={19} /></button></header>
        <div className="guard-collection-panel-body">
          {error && <p className="collection-inline-error" role="alert">{error}<button type="button" onClick={() => refreshRef.current?.()}><RefreshCw size={15} /> Retry</button></p>}
          <CollectionScanInput key={expanded.session_id} session={expanded} accept={accept} refresh={() => refreshRef.current?.()} canReceive={() => expandedRef.current === expanded.session_id} />
          <GuardCollectionStatus session={expanded} onScanNext={() => { setExpandedId(null); navigate('/verify-collection'); }} />
        </div>
      </section>}
      {error && !expanded && <button className="guard-collection-sync-error" type="button" onClick={() => refreshRef.current?.()}><RefreshCw size={15} />Progress offline · Retry</button>}
      <div className="guard-collection-pills">{sessions.map(session => {
        const scanned = session.parcels.filter(parcel => parcel.barcode_status === 'MATCHED').length;
        const photos = session.parcels.filter(parcel => parcel.photo_present).length;
        const terminal = session.status !== ACTIVE_VERIFICATION;
        return <div className={`guard-collection-pill ${session.status === 'COMPLETED' ? 'completed' : ''}`} key={session.session_id}>
          <button type="button" aria-expanded={session.session_id === expandedId} onClick={() => openSession(session.session_id)}>
            {terminal ? <Check size={16} /> : <ChevronUp size={16} />}<span><strong>{session.unit_reference}</strong>
              <small>{session.status === 'COMPLETED' ? 'Completed' : terminal ? session.status.toLowerCase() : `${scanned}/${session.parcels.length} scanned · ${photos}/${session.parcels.length} photos`}</small></span>
          </button>{terminal && <button type="button" title="Dismiss collection" aria-label={`Dismiss collection ${session.unit_reference}`} onClick={() => { dismiss(session.session_id); if (expandedId === session.session_id) setExpandedId(null); }}><X size={15} /></button>}
        </div>;
      })}<button className="guard-new-collection" type="button" onClick={() => { setExpandedId(null); navigate('/verify-collection'); }}><QrCode size={17} /> New collection</button></div>
    </aside>}
    {toast && <div className="guard-collection-toast workspace-theme-surface" role="status"><Check size={18} />{toast}<button type="button" aria-label="Dismiss collection notification" onClick={() => setToast('')}><X size={16} /></button></div>}
  </GuardCollectionsContext.Provider>;
}

export function GuardCollectionsProvider({ children }) {
  const { user } = useAuth();
  if (user?.role !== 'GUARD') return children;
  return <GuardCollectionWorkspace key={user.user_id} guardId={user.user_id}>{children}</GuardCollectionWorkspace>;
}
export function useGuardCollections() { return useContext(GuardCollectionsContext); }
