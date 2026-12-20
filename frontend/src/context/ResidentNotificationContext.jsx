import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ToastCard } from '../components/common/ToastCard.jsx';

import { useAuth } from "./AuthContext.jsx";
import { getUnreadNotificationCount, markNotificationRead } from "../services/api.js";
import { resumeBrowserPushForCurrentBrowser } from "../services/browserPush.js";
import { acquireRealtimeSocket, releaseRealtimeSocket } from "../services/socket.js";
import { navigate } from "../utils/navigation.js";
import { notificationPath } from '../utils/notificationDestinations.js';

const ResidentNotificationContext = createContext(null);
const NOTIFICATIONS_PATH = "/notifications";
const READ_MARKER = "read_notification";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One toast stands for every notification that arrives while it is showing.
function nextToast(current, notification, isResident) {
  const parcelCount = notification.type === 'PARCEL_ARRIVAL' ? notification.parcel_count || 1 : 0;
  // An updated thread notification replaces its own text instead of counting twice.
  if (current?.ids.includes(notification.notification_id)) {
    return current.ids.length === 1
      ? { ...current, title: notification.title || current.title, message: notification.message || current.message }
      : current;
  }

  if (!current) {
    return {
      ids: [notification.notification_id],
      parcelCount,
      type: notification.type || 'NOTIFICATION',
      title: notification.title || 'New notification',
      message: notification.message || 'You have a new notification.',
      path: notificationPath(notification, isResident)
    };
  }

  const ids = [...current.ids, notification.notification_id];
  if (current.type === 'PARCEL_ARRIVAL' && notification.type === 'PARCEL_ARRIVAL') {
    const totalParcels = current.parcelCount + parcelCount;
    return { ids, type: 'PARCEL_ARRIVAL', parcelCount: totalParcels, title: `${totalParcels} parcels ready for collection`,
      message: 'Open My Parcels for pickup details.', path: '/dashboard' };
  }
  return { ids, type: 'NOTIFICATION', title: `${ids.length} new notifications`,
    message: 'Open Notifications to see them.', path: NOTIFICATIONS_PATH };
}

export function ResidentNotificationProvider({ children }) {
  const { token, user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [latestNotification, setLatestNotification] = useState(null);
  const [readVersion, setReadVersion] = useState(0);
  const [realtimeToast, setRealtimeToast] = useState(null);
  const seenNotificationIds = useRef(new Set());
  const countRequest = useRef(0);
  const hasNotificationSession = Boolean(token && user?.user_id);
  const isResident = user?.role === 'RESIDENT';
  const readQueue = useMemo(() => ({ pending: new Set(), inFlight: new Set() }), [user?.user_id]);
  const currentReadQueue = useRef(readQueue);
  currentReadQueue.current = readQueue;

  const refreshUnreadCount = useCallback(async () => {
    const request = ++countRequest.current;
    if (!hasNotificationSession) {
      setUnreadCount(0);
      return 0;
    }

    try {
      const data = await getUnreadNotificationCount();
      const nextCount = Math.max(0, Number(data?.unread_count || 0));
      if (request === countRequest.current) setUnreadCount(nextCount);
      return nextCount;
    } catch (error) {
      return null;
    }
  }, [hasNotificationSession, user?.user_id]);

  const flushPendingReads = useCallback(async () => {
    if (!hasNotificationSession || currentReadQueue.current !== readQueue) return;
    const ids = [...readQueue.pending].filter(id => !readQueue.inFlight.has(id));
    if (!ids.length) return;
    let changed = false;
    await Promise.all(ids.map(async id => {
      readQueue.inFlight.add(id);
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        await markNotificationRead(id, { signal: controller.signal });
        readQueue.pending.delete(id);
        changed = true;
      } catch (error) {
        const status = error.status;
        if (error.code === 'AUTH_ACCOUNT_CHANGED' || (status >= 400 && status < 500 && ![408, 429].includes(status))) {
          readQueue.pending.delete(id);
        }
      } finally {
        window.clearTimeout(timeout);
        readQueue.inFlight.delete(id);
      }
    }));
    if (changed && currentReadQueue.current === readQueue) {
      setReadVersion(current => current + 1);
      void refreshUnreadCount();
    }
  }, [hasNotificationSession, readQueue, refreshUnreadCount]);

  const markRead = useCallback(ids => {
    if (!hasNotificationSession) return;
    ids.filter(id => UUID.test(id || '')).forEach(id => readQueue.pending.add(id));
    void flushPendingReads();
  }, [hasNotificationSession, readQueue, flushPendingReads]);

  useEffect(() => {
    if (!hasNotificationSession) {
      ++countRequest.current;
      seenNotificationIds.current.clear();
      setUnreadCount(0);
      setLatestNotification(null);
      setRealtimeToast(null);
      return undefined;
    }

    void refreshUnreadCount();
    // Keep this browser's push linked to the account that is signed in here.
    void resumeBrowserPushForCurrentBrowser().catch(() => {});
    const socket = acquireRealtimeSocket();

    function handleNotificationCreated(notification) {
      const notificationId = notification?.notification_id;
      // "updated" means more replies or mentions were added to an unread thread notification.
      const isUpdate = notification?.updated === true;

      if (!notificationId || (seenNotificationIds.current.has(notificationId) && !isUpdate)) {
        return;
      }

      seenNotificationIds.current.add(notificationId);
      setLatestNotification(notification);
      if (!isUpdate) setUnreadCount((current) => current + 1);

      // The Notifications page shows new items in its list, so it needs no toast.
      if (document.visibilityState === "visible" && document.hasFocus() && window.location.pathname !== NOTIFICATIONS_PATH) {
        setRealtimeToast((current) => nextToast(current, notification, isResident));
      }

      void refreshUnreadCount();
    }

    // Read in another tab or on another device.
    function handleNotificationRead() {
      setReadVersion((current) => current + 1);
      void refreshUnreadCount();
    }

    function refreshAfterReconnect() {
      void flushPendingReads();
      setReadVersion(current => current + 1);
      void refreshUnreadCount();
    }
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') refreshAfterReconnect();
    }

    // A Browser Push link carries the notification it came from, so opening it marks it read.
    function consumeReadMarker() {
      const url = new URL(window.location.href);
      const notificationId = url.searchParams.get(READ_MARKER);
      if (!notificationId) return;
      url.searchParams.delete(READ_MARKER);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      void markRead([notificationId]);
    }

    consumeReadMarker();
    socket.on("notification:created", handleNotificationCreated);
    socket.on("notification:read", handleNotificationRead);
    socket.on('connect', refreshAfterReconnect);
    window.addEventListener('online', refreshAfterReconnect);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener("popstate", consumeReadMarker);
    const retryTimer = window.setInterval(() => { void flushPendingReads(); }, 10000);

    return () => {
      socket.off("notification:created", handleNotificationCreated);
      socket.off("notification:read", handleNotificationRead);
      socket.off('connect', refreshAfterReconnect);
      window.removeEventListener('online', refreshAfterReconnect);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      ++countRequest.current;
      window.removeEventListener("popstate", consumeReadMarker);
      window.clearInterval(retryTimer);
      releaseRealtimeSocket();
    };
  }, [hasNotificationSession, isResident, markRead, flushPendingReads, refreshUnreadCount, user?.user_id]);

  useEffect(() => {
    if (!realtimeToast) {
      return undefined;
    }

    // Each grouped arrival restarts the five seconds.
    const timeoutId = window.setTimeout(() => {
      setRealtimeToast(null);
    }, 5000);

    return () => window.clearTimeout(timeoutId);
  }, [realtimeToast]);

  function handleToastClick() {
    const toast = realtimeToast;
    setRealtimeToast(null);
    if (!toast) return;

    markRead(toast.ids);
    if (toast.path) navigate(toast.path);
  }

  const value = useMemo(
    () => ({
      unreadCount,
      latestNotification,
      readVersion,
      refreshUnreadCount,
      markRead,
      markAllReadLocally() {
        setUnreadCount(0);
      }
    }),
    [latestNotification, readVersion, refreshUnreadCount, markRead, unreadCount]
  );

  return (
    <ResidentNotificationContext.Provider value={value}>
      {children}
      {realtimeToast && (
        <ToastCard className="resident-realtime-toast workspace-theme-surface"
          notificationType={realtimeToast.type}
          title={realtimeToast.title}
          message={realtimeToast.message}
          onOpen={handleToastClick} onClose={() => setRealtimeToast(null)} closeLabel="Dismiss notification" />
      )}
    </ResidentNotificationContext.Provider>
  );
}

export function useResidentNotifications() {
  const context = useContext(ResidentNotificationContext);

  if (!context) {
    throw new Error("useResidentNotifications must be used inside ResidentNotificationProvider.");
  }

  return context;
}
