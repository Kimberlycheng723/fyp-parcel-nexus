import { useEffect, useRef, useState } from 'react';
import { deleteIssueDraft, getIssueDraft, getIssueDraftPhoto, saveIssueDraft } from '../services/api.js';
import { emptyIssueDraft, hasIssueDraftProgress, issueDraftPayload, issueDraftSignature } from '../utils/issueDraft.js';
import { getAccessToken } from '../services/tokenStorage.js';

const pendingWrites = new Map();

function waitForPendingIssueDraft(owner) {
  return pendingWrites.get(owner)?.catch(() => {});
}

export function useIssueReportDraft({ user, token, values, onRestore, enabled = true }) {
  const staff = ['ADMIN', 'GUARD'].includes(user?.role);
  const sessionRef = useRef(null);
  const restoreRef = useRef(onRestore);
  const [phase, setPhase] = useState(enabled ? 'loading' : 'editing');
  const [savedDraft, setSavedDraft] = useState(null);
  const [status, setStatus] = useState('idle');
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState('');
  restoreRef.current = onRestore;
  const current = sessionRef.current;
  if (current?.owner === user?.user_id) current.latest = values;

  function notify(session, action) {
    if (session.mounted && sessionRef.current === session && !session.accountChanged) action();
  }

  function accountChanged(session) {
    if (session.token === getAccessToken()) return false;
    notify(session, () => { setPhase('account-changed'); setError('Your signed-in account changed in another tab. Reopen this page to continue.'); });
    session.accountChanged = true;
    return true;
  }

  function queueSave(session) {
    if (!session?.ready || session.stopped || session.conflict) return Promise.resolve(session?.version || 0);
    const task = session.tail.catch(() => {}).then(async () => {
      if (session.stopped || session.conflict) return session.version;
      const snapshot = session.latest;
      const signature = issueDraftSignature(snapshot);
      if (signature === session.signature) return session.version;
      notify(session, () => { setStatus('saving'); setError(''); });
      try {
        let result;
        if (!hasIssueDraftProgress(snapshot)) {
          result = await deleteIssueDraft(session.version, { accessToken: session.token, staffDraft: session.staff });
        } else {
          const keptEvidenceIds = [], evidence = [];
          snapshot.evidence.forEach(file => {
            const id = session.photos.get(file);
            if (id) keptEvidenceIds.push(id);
            else evidence.push(file);
          });
          result = await saveIssueDraft({ payload: issueDraftPayload(snapshot), version: session.version, keptEvidenceIds, evidence }, { accessToken: session.token, staffDraft: session.staff });
          if (!result.draft || !Number.isSafeInteger(result.version)) throw new Error('The draft could not be saved. Please retry.');
          result.draft.evidence.slice(keptEvidenceIds.length).forEach((photo, index) => session.photos.set(evidence[index], photo.evidence_id));
          session.photos = new Map(snapshot.evidence.map(file => [file, session.photos.get(file)]));
        }
        session.version = result.version;
        session.signature = signature;
        clearTimeout(session.retryTimer); session.retries = 0;
        notify(session, () => { setSavedAt(result.draft?.saved_at || null); setStatus(signature !== issueDraftSignature(session.latest) ? 'saving' : result.draft ? 'saved' : 'idle'); });
        return session.version;
      } catch (requestError) {
        session.conflict = requestError.status === 409;
        notify(session, () => {
          setStatus(session.conflict ? 'conflict' : 'error');
          setError(session.conflict ? 'This draft changed in another tab. Reload the saved draft before continuing.' : 'Your latest changes could not be saved. Keep this page open and retry.');
        });
        if (!session.conflict && session.mounted && session.retries < 3) {
          clearTimeout(session.retryTimer);
          session.retryTimer = setTimeout(() => { void queueSave(session).catch(() => {}); }, [2000, 5000, 15000][session.retries++]);
        }
        throw requestError;
      }
    });
    session.tail = task;
    pendingWrites.set(session.owner, task);
    const finished = () => { if (pendingWrites.get(session.owner) === task) pendingWrites.delete(session.owner); };
    void task.then(finished, finished);
    return task;
  }

  async function load(session) {
    notify(session, () => { setPhase('loading'); setError(''); });
    session.ready = false;
    try {
      // A quick return to this route must observe the save started while leaving it.
      await waitForPendingIssueDraft(session.owner);
      const result = await getIssueDraft({ accessToken: session.token, staffDraft: session.staff });
      if (!session.mounted || sessionRef.current !== session || session.accountChanged || accountChanged(session)) return;
      session.version = result.version || 0;
      session.conflict = false;
      setSavedDraft(result.draft || null);
      setPhase(result.draft ? 'prompt' : 'editing');
      session.ready = !result.draft;
      session.signature = issueDraftSignature(emptyIssueDraft(session.staff));
      if (!result.draft) restoreRef.current(emptyIssueDraft(session.staff));
      setStatus('idle');
    } catch (requestError) {
      notify(session, () => { setPhase('load-error'); setError('Unable to check for a saved draft. Please retry.'); });
    }
  }

  useEffect(() => {
    if (!enabled || !user?.user_id || (!staff && user.role !== 'RESIDENT')) return;
    const session = { owner: user.user_id, token, staff, mounted: true, ready: false, stopped: false, paused: false, conflict: false, version: 0,
      latest: values, signature: issueDraftSignature(emptyIssueDraft(staff)), photos: new Map(), tail: Promise.resolve(), timer: null, retryTimer: null, retries: 0 };
    sessionRef.current = session;
    void load(session);
    const flush = () => { clearTimeout(session.timer); void queueSave(session).catch(() => {}); };
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    const beforeUnload = event => {
      if (session.ready && !session.stopped && issueDraftSignature(session.latest) !== session.signature) {
        flush();
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const online = () => { if (session.ready && !session.conflict) flush(); };
    const storage = event => { if (event.key === 'parcel_nexus_access_token' || event.key === null) accountChanged(session); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('online', online);
    window.addEventListener('storage', storage);
    return () => {
      clearTimeout(session.timer);
      clearTimeout(session.retryTimer);
      session.mounted = false;
      flush();
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('online', online);
      window.removeEventListener('storage', storage);
    };
  }, [user?.user_id, enabled, staff]);

  useEffect(() => {
    const session = sessionRef.current;
    if (phase !== 'editing' || !session?.ready || session.paused || session.stopped || session.conflict) return;
    if (issueDraftSignature(values) === session.signature) return;
    setStatus('saving');
    clearTimeout(session.timer);
    session.timer = setTimeout(() => { void queueSave(session).catch(() => {}); }, 500);
    return () => clearTimeout(session.timer);
  }, [values, phase]);

  async function continueDraft() {
    const session = sessionRef.current;
    if (!session || phase !== 'prompt' || accountChanged(session)) return;
    setPhase('restoring'); setError('');
    try {
      const result = await getIssueDraft({ accessToken: session.token, staffDraft: session.staff });
      if (!result.draft) { await load(session); return; }
      const draft = result.draft;
      const files = await Promise.all(draft.evidence.map(async photo => {
        const { blob } = await getIssueDraftPhoto(photo.evidence_id, { accessToken: session.token, staffDraft: session.staff });
        return new File([blob], photo.original_filename, { type: photo.mime_type, lastModified: Date.parse(draft.saved_at) });
      }));
      if (!session.mounted || sessionRef.current !== session || session.accountChanged || accountChanged(session)) return;
      const restored = { ...emptyIssueDraft(session.staff), ...draft.payload, parcel: draft.parcel || null, evidence: files,
        ...(session.staff ? { reportingResident: draft.reportingResident || null } : {}) };
      delete restored.parcelId;
      session.photos = new Map(files.map((file, index) => [file, draft.evidence[index].evidence_id]));
      session.version = result.version;
      session.latest = restored;
      session.signature = issueDraftSignature(restored);
      session.ready = true;
      session.conflict = false;
      restoreRef.current(restored);
      setSavedAt(draft.saved_at); setStatus('saved'); setPhase('editing'); setSavedDraft(null);
      if (draft.payload.parcelId && !draft.parcel) setError('Your previously selected parcel is no longer available. Please select a parcel again.');
      if (session.staff && draft.payload.residentUserId && !draft.reportingResident) setError('The previously selected resident is no longer available. Please select a resident again.');
    } catch (requestError) {
      notify(session, () => { setPhase('prompt'); setError('Unable to restore the complete draft and its photos. Please retry. This attempt has not changed your saved draft.'); });
    }
  }

  async function startNew() {
    const session = sessionRef.current;
    if (!session || phase !== 'prompt' || accountChanged(session)) return;
    setPhase('discarding'); setError('');
    try {
      const result = await deleteIssueDraft(session.version, { accessToken: session.token, staffDraft: session.staff });
      if (!session.mounted || sessionRef.current !== session || session.accountChanged || accountChanged(session)) return;
      const empty = emptyIssueDraft(session.staff);
      session.version = result.version; session.photos.clear(); session.latest = empty;
      session.signature = issueDraftSignature(empty); session.ready = true;
      restoreRef.current(empty);
      setSavedDraft(null); setSavedAt(null); setStatus('idle'); setPhase('editing');
    } catch (requestError) {
      notify(session, () => { setPhase('prompt'); setError('The saved draft was not deleted. It may have changed in another tab. Please reload it and try again.'); });
    }
  }

  async function prepareSubmission() {
    const session = sessionRef.current;
    if (!session?.ready || session.conflict || phase !== 'editing') throw new Error('Continue or reload your saved draft before submitting.');
    session.paused = true;
    clearTimeout(session.timer);
    try {
      if (accountChanged(session)) throw new Error('Your signed-in account changed. Please reopen this page.');
      const version = await queueSave(session);
      if (accountChanged(session)) throw new Error('Your signed-in account changed. Please reopen this page.');
      return version;
    }
    catch (requestError) { session.paused = false; throw requestError; }
  }

  function submissionFinished(succeeded, requestError) {
    const session = sessionRef.current;
    if (!session) return;
    if (succeeded) { session.stopped = true; clearTimeout(session.timer); clearTimeout(session.retryTimer); setStatus('idle'); }
    else {
      session.paused = false;
      if (requestError?.status === 409 && requestError.code === 'DRAFT_CONFLICT') {
        session.conflict = true; setStatus('conflict'); setError('This draft changed in another tab. Reload the saved draft before continuing.');
      }
    }
  }

  function retry() {
    const session = sessionRef.current;
    if (phase === 'account-changed') { window.location.reload(); return; }
    if (phase === 'load-error' || phase === 'prompt') return load(session);
    if (session?.conflict) {
      if (!accountChanged(session)) return load(session);
    } else void queueSave(session).catch(() => {});
  }

  return { phase, status, error, savedAt, savedDraft, continueDraft, startNew, retry, prepareSubmission, submissionFinished };
}
