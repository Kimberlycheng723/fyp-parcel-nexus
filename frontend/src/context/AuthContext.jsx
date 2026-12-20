import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

import { apiRequest, manageParcelTraceReference, waitForDeviceModel } from "../services/api.js";
import { clearTraceSession, watchTraceSession } from '../utils/parcelTraceSession.js';
import { clearListSession } from '../hooks/useListSessionState.js';
import { adoptTabAccessToken, getAccessToken, isTabSignedOut, removeAccessToken, setAccessToken, signOutThisTab } from "../services/tokenStorage.js";
import { navigate, replaceNavigate } from "../utils/navigation.js";
import { acquireRealtimeSocket, pauseRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { assertCurrentAuthAccount, bindAuthAccount, browserAuthToken, publishBrowserAuth, readBrowserAuth,
  requestBrowserAuthToken, subscribeBrowserAuth } from '../services/authTabSync.js';
import { AccountChangedDialog } from '../components/layout/AccountChangedDialog.jsx';
import { stopLocalBrowserPush } from '../services/browserPush.js';

const AuthContext = createContext(null);
const SESSION_NOTICE_KEY = "parcel_nexus_session_notice";
const SESSION_EXPIRED_EVENT = "parcel-nexus-session-expired";
export const SESSION_EXPIRED_MESSAGE = "You\u2019ve been signed out. Please sign in again to continue.";
export const OTHER_TAB_SIGNED_OUT_MESSAGE = 'You were signed out in another tab.';

function decodeJwtPayload(tokenValue) {
  try {
    const payload = tokenValue?.split(".")?.[1];

    if (!payload) {
      return null;
    }

    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");

    return JSON.parse(window.atob(padded));
  } catch (error) {
    return null;
  }
}

function tokenExpiryTime(tokenValue) {
  const payload = decodeJwtPayload(tokenValue);

  if (!payload?.exp) {
    return null;
  }

  return Number(payload.exp) * 1000;
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAccessToken());
  const [user, setUser] = useState(null);
  const [staffPhotoVersions, setStaffPhotoVersions] = useState({});
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [accountChange, setAccountChange] = useState(null);
  const userRef = useRef(user);
  userRef.current = user;

  function checkBrowserAccount(snapshot = readBrowserAuth()) {
    if (!userRef.current || !snapshot) return;
    if (snapshot.status === 'signed-out') {
      clearSession({ external: true });
      sessionStorage.setItem(SESSION_NOTICE_KEY, OTHER_TAB_SIGNED_OUT_MESSAGE);
      replaceNavigate('/login');
      return;
    }
    if (snapshot.user?.user_id !== userRef.current.user_id) {
      pauseRealtimeSocket(true);
      setAccountChange(snapshot);
      if (!browserAuthToken(snapshot)) requestBrowserAuthToken(snapshot);
    } else {
      const latestToken = browserAuthToken(snapshot);
      if (latestToken) { adoptTabAccessToken(latestToken); setToken(latestToken); }
      else requestBrowserAuthToken(snapshot);
      setAccountChange(null);
      pauseRealtimeSocket(false);
    }
  }

  function clearSession({ expired = false, external = false, thisTabOnly = false } = {}) {
    if (!external && !thisTabOnly) {
      try { assertCurrentAuthAccount(); } catch { return false; }
    }
    clearTraceSession();
    clearListSession();
    if (external || thisTabOnly) signOutThisTab();
    else { removeAccessToken(); publishBrowserAuth(null); }
    bindAuthAccount(null);
    userRef.current = null;
    setToken(null);
    setUser(null);
    setStaffPhotoVersions({});
    setAccountChange(null);
    pauseRealtimeSocket(true);

    if (expired) {
      sessionStorage.setItem(SESSION_NOTICE_KEY, SESSION_EXPIRED_MESSAGE);
      replaceNavigate("/login");
    }
    return true;
  }

  async function refreshUser() {
    if (userRef.current) {
      try { assertCurrentAuthAccount(); } catch { return null; }
    }
    const currentToken = getAccessToken();

    if (!currentToken) {
      if (userRef.current) clearSession({ thisTabOnly: true });
      setIsCheckingSession(false);
      return null;
    }

    try {
      const data = await apiRequest("/auth/me");
      if (getAccessToken() !== currentToken) { checkBrowserAccount(); return null; }
      const shared = readBrowserAuth();
      if (shared?.status === 'signed-in' && shared.user.user_id !== data.user.user_id) {
        userRef.current = data.user;
        bindAuthAccount(data.user.user_id);
        setUser(data.user);
        checkBrowserAccount(shared);
        return null;
      }
      bindAuthAccount(data.user.user_id);
      userRef.current = data.user;
      setUser(data.user);
      setToken(currentToken);
      pauseRealtimeSocket(false);
      return data.user;
    } catch (error) {
      if (error.code === 'AUTH_ACCOUNT_CHANGED') return null;
      if (getAccessToken() !== currentToken) { checkBrowserAccount(); return null; }
      clearSession({ expired: error.status === 401 });
      return null;
    } finally {
      setIsCheckingSession(false);
    }
  }

  async function login({ email, password, remember = false }) {
    await waitForDeviceModel();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    let data;
    try {
      data = await apiRequest("/auth/login", {
        method: "POST",
        body: { email, password, remember: remember === true },
        signal: controller.signal
      });
      if (controller.signal.aborted) throw controller.signal.reason;
    } catch (error) {
      if (controller.signal.aborted) throw new Error('Sign-in is taking too long. Check your connection and try again.');
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }

    setAccessToken(data.accessToken, remember);
    bindAuthAccount(data.user.user_id);
    userRef.current = data.user;
    publishBrowserAuth(data.user, data.accessToken);
    setAccountChange(null);
    pauseRealtimeSocket(false);
    setToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    const referenceId = clearTraceSession();
    if (referenceId) void manageParcelTraceReference(referenceId, 'DELETE').catch(() => {});
    await stopLocalBrowserPush().catch(() => {});
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      await apiRequest("/auth/logout", {
        method: "POST", signal: controller.signal
      });
    } catch (error) {
      // Clear this browser even when the server cannot be reached.
      if (error.status === 0 || error.name === 'AbortError') {
        void stopLocalBrowserPush({ unsubscribe: true }).catch(() => {});
      }
    } finally {
      window.clearTimeout(timeout);
    }

    if (clearSession()) {
      void stopLocalBrowserPush().catch(() => {});
      navigate("/login");
    }
  }

  useEffect(() => {
    const unsubscribe = subscribeBrowserAuth(checkBrowserAccount);
    let cancelled = false;
    async function restoreSession() {
      if (!getAccessToken() && !isTabSignedOut()) {
        let requestedRevision;
        for (let attempt = 0; attempt <= 20 && !cancelled; attempt += 1) {
          if (getAccessToken() || isTabSignedOut()) break;
          const snapshot = readBrowserAuth();
          if (snapshot?.status !== 'signed-in') break;
          const sharedToken = browserAuthToken(snapshot);
          const expiresAt = tokenExpiryTime(sharedToken);
          if (sharedToken && expiresAt > Date.now()) {
            adoptTabAccessToken(sharedToken);
            break;
          }
          if (requestedRevision !== snapshot.revision) {
            requestBrowserAuthToken(snapshot);
            requestedRevision = snapshot.revision;
          }
          if (attempt < 20) await new Promise(resolve => window.setTimeout(resolve, 100));
        }
      }
      if (!cancelled) await refreshUser();
    }
    void restoreSession();
    return () => { cancelled = true; unsubscribe(); bindAuthAccount(null); };
  }, []);

  useEffect(() => {
    if (!user?.user_id) return;
    const manage = method => id => void manageParcelTraceReference(id, method).catch(() => {});
    return watchTraceSession(`${user.user_id}:${user.role}`, manage('HEAD'), manage('DELETE'));
  }, [user?.user_id, user?.role]);

  useEffect(() => {
    function handleSessionExpired() {
      clearSession({ expired: true });
    }

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    const socket = acquireRealtimeSocket();
    const revoked = () => clearSession({ expired: true });
    const photoChanged = event => {
      if (!event?.user_id || !['ADMIN', 'GUARD', 'SUPER_ADMIN'].includes(user.role)) return;
      setStaffPhotoVersions(current => ({ ...current, [event.user_id]: event.profile_photo_updated_at || null }));
      if (event.user_id === user.user_id) void refreshUser();
    };
    socket.on('auth:revoked', revoked);
    socket.on('profile:photo-changed', photoChanged);
    return () => { socket.off('auth:revoked', revoked); socket.off('profile:photo-changed', photoChanged); releaseRealtimeSocket(); };
  }, [token, user?.user_id]);

  useEffect(() => {
    if (!token) {
      return undefined;
    }

    const expiresAt = tokenExpiryTime(token);

    if (!expiresAt) {
      return undefined;
    }

    const delay = expiresAt - Date.now();

    if (delay <= 0) {
      clearSession({ expired: true });
      return undefined;
    }

    const timer = window.setTimeout(() => {
      clearSession({ expired: true });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [token]);

  const value = useMemo(
    () => ({
      token,
      user,
      staffPhotoVersions,
      isAuthenticated: Boolean(token && user),
      isCheckingSession,
      login,
      logout,
      clearSession,
      refreshUser
    }),
    [token, user, isCheckingSession, staffPhotoVersions]
  );

  async function continueAsBrowserAccount() {
    let snapshot = readBrowserAuth();
    if (snapshot?.status !== 'signed-in') { checkBrowserAccount(snapshot); return; }
    requestBrowserAuthToken(snapshot);
    let latestToken = browserAuthToken(snapshot);
    for (let attempt = 0; !latestToken && attempt < 20; attempt += 1) {
      await new Promise(resolve => window.setTimeout(resolve, 100));
      snapshot = readBrowserAuth();
      if (snapshot?.status !== 'signed-in') { checkBrowserAccount(snapshot); return; }
      latestToken = browserAuthToken(snapshot);
    }
    if (!latestToken) throw new Error('Unable to restore this account. Please sign in again.');
    adoptTabAccessToken(latestToken);
    window.location.reload();
  }

  return <AuthContext.Provider value={value}>{children}
    {accountChange && <AccountChangedDialog name={accountChange.user.name} onContinue={continueAsBrowserAccount}
      onSignIn={() => { clearSession({ thisTabOnly: true }); window.location.assign('/login'); }} />}
  </AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
