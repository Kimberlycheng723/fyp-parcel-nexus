import { createContext, useContext, useEffect, useMemo, useState } from "react";

import { apiRequest } from "../services/api.js";
import { getAccessToken, removeAccessToken, setAccessToken } from "../services/tokenStorage.js";
import { navigate, replaceNavigate } from "../utils/navigation.js";
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';

const AuthContext = createContext(null);
const SESSION_NOTICE_KEY = "parcel_nexus_session_notice";
const SESSION_EXPIRED_EVENT = "parcel-nexus-session-expired";
export const SESSION_EXPIRED_MESSAGE = "You\u2019ve been logged out. Please log in again to continue.";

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
  const [isCheckingSession, setIsCheckingSession] = useState(Boolean(getAccessToken()));

  function clearSession({ expired = false } = {}) {
    removeAccessToken();
    setToken(null);
    setUser(null);
    setStaffPhotoVersions({});

    if (expired) {
      sessionStorage.setItem(SESSION_NOTICE_KEY, SESSION_EXPIRED_MESSAGE);
      replaceNavigate("/login");
    }
  }

  async function refreshUser() {
    const currentToken = getAccessToken();

    if (!currentToken) {
      clearSession();
      setIsCheckingSession(false);
      return null;
    }

    try {
      const data = await apiRequest("/auth/me");
      setUser(data.user);
      setToken(currentToken);
      return data.user;
    } catch (error) {
      clearSession({ expired: error.status === 401 });
      return null;
    } finally {
      setIsCheckingSession(false);
    }
  }

  async function login({ email, password, remember = true }) {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: { email, password }
    });

    setAccessToken(data.accessToken, remember);
    setToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    try {
      await apiRequest("/auth/logout", {
        method: "POST"
      });
    } catch (error) {
      // Clear this browser even when the server cannot be reached.
    }

    clearSession();
    navigate("/login");
  }

  useEffect(() => {
    refreshUser();
  }, []);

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

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
