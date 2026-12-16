const KEY = 'parcel_trace_search';
const IDLE = 30 * 60 * 1000;
export const TRACE_SESSION_EXPIRED = 'parcel-trace-session-expired';

function read() {
  try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; }
}

export function readTraceSession(owner) {
  const snapshot = read();
  return snapshot?.owner === owner && Date.now() - snapshot.activeAt < IDLE ? snapshot : {};
}

export function writeTraceSession(owner, state) {
  if (!owner) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...state, owner, activeAt: Date.now() })); } catch { /* storage unavailable */ }
}

export function clearTraceSession() {
  const id = read()?.reference?.uploadId;
  try { sessionStorage.removeItem(KEY); sessionStorage.removeItem('parcel_trace_3_search'); } catch { /* storage unavailable */ }
  return id;
}

export function watchTraceSession(owner, renew, discard) {
  let lastRenewal = 0;
  function check(interaction = false) {
    const snapshot = read();
    if (!snapshot) return;
    const now = Date.now();
    if (snapshot.owner !== owner || now - snapshot.activeAt >= IDLE) {
      const id = clearTraceSession();
      if (id && snapshot.owner === owner) discard(id);
      window.dispatchEvent(new Event(TRACE_SESSION_EXPIRED));
      return;
    }
    if (!interaction) return;
    if (now - snapshot.activeAt >= 1000) writeTraceSession(owner, snapshot);
    if (snapshot.reference?.uploadId && now - lastRenewal >= 5 * 60 * 1000) {
      lastRenewal = now;
      renew(snapshot.reference.uploadId);
    }
  }
  const activity = () => check(true);
  const inspect = () => check();
  const events = ['pointerdown', 'keydown', 'scroll'];
  for (const event of events) window.addEventListener(event, activity, { passive: true, capture: true });
  window.addEventListener('pageshow', inspect);
  document.addEventListener('visibilitychange', inspect);
  const interval = setInterval(inspect, 1000);
  inspect();
  return () => {
    for (const event of events) window.removeEventListener(event, activity, true);
    window.removeEventListener('pageshow', inspect);
    document.removeEventListener('visibilitychange', inspect);
    clearInterval(interval);
  };
}
