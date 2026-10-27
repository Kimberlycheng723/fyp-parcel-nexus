import { ArrowRight, QrCode } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getActiveCollectionVerifications } from '../services/api.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { clearResidentCollectionSession, getResidentCollectionSession, saveVerificationReference } from '../utils/collectionSession.js';
import { ACTIVE_VERIFICATION, remainingSeconds, verificationProgress } from '../utils/collectionVerification.js';
import { navigate } from '../utils/navigation.js';

const canResume = session => session?.status === ACTIVE_VERIFICATION && remainingSeconds(session.expires_at) > 0;

export function ResidentCollectionResume({ residentId }) {
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const refreshRef = useRef(null);

  useEffect(() => {
    let disposed = false, running = false, pending = false, timer, controller;
    async function refresh() {
      if (disposed || document.visibilityState === 'hidden') return;
      if (running) { pending = true; return; }
      running = true; pending = false;
      window.clearTimeout(timer);
      controller = new AbortController();
      setChecking(true);
      let active = [];
      try {
        const response = await getActiveCollectionVerifications({ signal: controller.signal });
        if (disposed) return;
        active = (response.verification_sessions || []).filter(canResume);
        setSessions(active); setError('');
      } catch (failure) {
        if (!disposed && failure.name !== 'AbortError') {
          if ([401, 403].includes(failure.status)) setSessions([]);
          setError('Your collection status could not be refreshed. Please try again.');
        }
      } finally {
        running = false;
        if (!disposed) {
          setChecking(false);
          if (pending) void refresh();
          else if (document.visibilityState !== 'hidden') timer = window.setTimeout(refresh, active.length ? 15000 : 30000);
        }
      }
    }
    function onVisible() {
      if (document.visibilityState === 'hidden') window.clearTimeout(timer);
      else void refresh();
    }
    refreshRef.current = refresh;
    const socket = acquireRealtimeSocket();
    socket.on('collection:verification-started', refresh);
    socket.on('collection:completed', refresh);
    socket.on('connect', refresh);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    void refresh();
    return () => {
      disposed = true;
      controller?.abort(); window.clearTimeout(timer); refreshRef.current = null;
      socket.off('collection:verification-started', refresh);
      socket.off('collection:completed', refresh);
      socket.off('connect', refresh);
      releaseRealtimeSocket();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
    };
  }, [residentId]);

  function resume(session) {
    if (!canResume(session)) {
      setSessions(current => current.filter(canResume));
      void refreshRef.current?.();
      return;
    }
    const saved = getResidentCollectionSession();
    if (saved && (saved.resident_id !== residentId || saved.collection?.collection_id !== session.collection_id)) clearResidentCollectionSession();
    saveVerificationReference(session, residentId);
    navigate('/parcel-collection');
  }

  if (!sessions.length && !error) return null;
  return <section className="resident-active-collections" aria-label="Active parcel verification">
    {sessions.map(session => {
      const progress = verificationProgress(session);
      return <div className="resident-collection-resume" key={session.session_id}>
        <QrCode size={24} aria-hidden="true" />
        <div><h2>Parcel verification in progress</h2><p>{progress.verified} of {progress.total} parcels verified</p></div>
        <button className="primary-button" type="button" onClick={() => resume(session)}>Resume verification<ArrowRight size={17} aria-hidden="true" /></button>
      </div>;
    })}
    {error && <div className="resident-collection-resume-error"><p role="alert">{error}</p><button className="secondary-button" type="button" disabled={checking} onClick={() => refreshRef.current?.()}>Retry</button></div>}
  </section>;
}
