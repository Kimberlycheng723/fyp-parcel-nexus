import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/api.js';
import { getAccessToken } from '../services/tokenStorage.js';

const DRAFT_REQUEST_TIMEOUT = 20000;

export function useParcelRegistrationDraft(onRestore) {
  const { user, token } = useAuth();
  const restore = useRef(onRestore); restore.current = onRestore;
  const version = useRef(0), generation = useRef(0);
  const [state, setState] = useState({ loading: true, error: '', hasSaved: false });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const current = ++generation.current, controller = new AbortController();
    if (user?.role !== 'GUARD') { setState({ loading: false, error: '', hasSaved: false }); return () => { ++generation.current; }; }
    setState({ loading: true, error: '', hasSaved: false });
    apiRequest('/parcel-registration/draft', { accessToken: token, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(DRAFT_REQUEST_TIMEOUT)]) }).then(result => {
      if (current !== generation.current || getAccessToken() !== token) return;
      version.current = result.version || 0;
      if (result.draft) restore.current(result.draft);
      setState({ loading: false, error: '', hasSaved: Boolean(result.draft) });
    }).catch(error => {
      if (!controller.signal.aborted && current === generation.current) setState({ loading: false, error: error.message || 'Unable to load saved registration.', hasSaved: false });
    });
    return () => { ++generation.current; controller.abort(); };
  }, [user?.user_id, user?.role, token, retry]);

  async function mutate(method, payload) {
    const current = generation.current;
    if (state.loading || state.error || getAccessToken() !== token) throw new Error('Reopen the registration to load your saved progress before continuing.');
    const result = await apiRequest('/parcel-registration/draft', {
      accessToken: token, method, signal: AbortSignal.timeout(DRAFT_REQUEST_TIMEOUT),
      body: { version: version.current, ...(payload ? { payload } : {}) }
    });
    if (current !== generation.current || getAccessToken() !== token) throw new Error('Your signed-in account changed. Please reopen registration.');
    version.current = result.version;
    return result;
  }
  return { ...state, version, retry: () => setRetry(v=>v+1), save: payload => mutate('PUT',payload), discard: () => mutate('DELETE'), completed: next => { version.current = next; setState(s=>({ ...s, hasSaved:false })); } };
}
