import { RequestError } from '../components/RequestError.jsx';
import { NotificationIcon } from '../components/NotificationIcon.jsx';
import {
  CheckCheck,
  Clock3,
  Inbox,
  MessageSquare,
  Package
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import notificationsEmptyArt from '../assets/notifications-empty.png';

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { CompactTablePagination } from '../components/CompactTablePagination.jsx';
import { LoadingSkeleton } from '../components/Spinner.jsx';
import { useAuth } from "../context/AuthContext.jsx";
import { useListSessionState } from '../hooks/useListSessionState.js';
import { useResidentNotifications } from "../context/ResidentNotificationContext.jsx";
import {
  getNotifications,
  getResidentParcelSummary,
  markAllNotificationsRead,
  markNotificationRead
} from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { notificationPath, PARCEL_NOTIFICATION_TYPES } from '../utils/notificationDestinations.js';

const PAGE_LIMIT = 10;
const RESIDENT_TABS = [
  { key: "all", label: "All", icon: Inbox },
  { key: "unread", label: "Unread", icon: Clock3 },
  { key: "parcels", label: "Parcels", icon: Package },
  { key: "disputes", label: "Issues", icon: MessageSquare }
];
const STAFF_TABS = RESIDENT_TABS.filter(tab => tab.key !== 'parcels');

function relativeTimestamp(value) {
  const timestamp = new Date(value).getTime();

  if (!Number.isFinite(timestamp)) return "";

  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "Just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;

  return new Intl.DateTimeFormat("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(timestamp));
}

function localDateKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "earlier";

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function malaysiaDateKeyFromOffset(daysAgo) {
  const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return localDateKey(date);
}

function groupLabel(value) {
  const key = localDateKey(value);
  if (key === malaysiaDateKeyFromOffset(0)) return "Today";
  if (key === malaysiaDateKeyFromOffset(1)) return "Yesterday";
  return "Earlier";
}

function matchesTab(notification, tab) {
  if (tab === "unread") return !notification.is_read;
  if (tab === "parcels") return PARCEL_NOTIFICATION_TYPES.has(notification.type);
  if (tab === "disputes") return notification.type === "DISPUTE_UPDATED";
  return true;
}

const EMPTY_COPY = {
  all: { title: 'No notifications yet', description: 'New notifications will appear here.' },
  unread: { title: 'You\u2019re all caught up', description: 'You\u2019ve read all your notifications.' },
  parcels: { title: 'No parcel notifications', description: 'Updates about your parcels will appear here.' },
  disputes: { title: 'No issue notifications', description: 'Updates about issues will appear here.' }
};

export function ResidentNotificationsPage() {
  const { user } = useAuth();
  const isResident = user?.role === "RESIDENT";
  const tabs = isResident ? RESIDENT_TABS : STAFF_TABS;
  const {
    latestNotification,
    markAllReadLocally,
    markOneReadLocally,
    refreshUnreadCount,
    unreadCount
  } = useResidentNotifications();
  const [activeTab, setActiveTab] = useListSessionState(!isResident && user ? `${user.user_id}:${user.role}` : null, 'notifications:tab', 'all');
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, total_pages: 0 });
  const [notificationCounts, setNotificationCounts] = useState({
    all: 0,
    unread: 0,
    parcels: 0,
    disputes: 0
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useListSessionState(user ? `${user.user_id}:${user.role}` : null, 'notifications:page-size', PAGE_LIMIT);
  const [unit, setUnit] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(null);
  const lastNotification = useRef(latestNotification);

  const loadNotifications = useCallback(async () => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setIsLoading(true);
    setError("");

    try {
      const data = await getNotifications({
        page,
        limit: pageSize,
        unreadOnly: activeTab === "unread",
        category: activeTab === 'parcels' || activeTab === 'disputes' ? activeTab : undefined
      }, { signal: request.signal });
      if (request.signal.aborted) return;
      const lastPage = Math.max(1, Number(data.pagination?.total_pages) || 1);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setNotifications(data.notifications || []);
      setPagination(data.pagination || { page, limit: pageSize, total: 0, total_pages: 0 });
      setNotificationCounts(data.counts || { all: 0, unread: 0, parcels: 0, disputes: 0 });
    } catch (requestError) {
      if (!request.signal.aborted) setError(requestError.message || "Unable to load notifications.");
    } finally {
      if (!request.signal.aborted) setIsLoading(false);
    }
  }, [activeTab, page, pageSize]);

  useEffect(() => {
    void loadNotifications();
    return () => requestRef.current?.abort();
  }, [loadNotifications]);

  useEffect(() => {
    if (!isResident) {
      setUnit(null);
      return undefined;
    }

    getResidentParcelSummary()
      .then((data) => setUnit(data?.unit || null))
      .catch(() => setUnit(null));
    return undefined;
  }, [isResident]);

  useEffect(() => {
    if (!latestNotification || latestNotification === lastNotification.current) return;
    lastNotification.current = latestNotification;
    void loadNotifications();
  }, [latestNotification, loadNotifications]);

  const visibleNotifications = useMemo(
    () => notifications.filter((notification) => matchesTab(notification, activeTab)),
    [activeTab, notifications]
  );

  const groups = useMemo(() => {
    const grouped = new Map();

    visibleNotifications.forEach((notification) => {
      const label = groupLabel(notification.created_at);
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label).push(notification);
    });

    return ["Today", "Yesterday", "Earlier"]
      .filter((label) => grouped.has(label))
      .map((label) => ({ label, items: grouped.get(label) }));
  }, [visibleNotifications]);

  const layoutProfile = isResident && unit
    ? { ...user, unit: { full_unit_code: unit.unit_full_code } }
    : user;

  function handleTabChange(tab) {
    setActiveTab(tab);
    setPage(1);
  }

  async function handleNotificationClick(notification) {
    if (!notification.is_read) {
      try {
        const data = await markNotificationRead(notification.notification_id);
        setNotifications((current) =>
          current.map((item) =>
            item.notification_id === notification.notification_id
              ? { ...item, ...(data.notification || {}), is_read: true }
              : item
          )
        );
        markOneReadLocally();
        setNotificationCounts((current) => ({
          ...current,
          unread: Math.max(0, current.unread - 1)
        }));
        void refreshUnreadCount();
      } catch (requestError) {
        setError(requestError.message || "Unable to mark this notification as read.");
        return;
      }
    }

    const destination = notificationPath(notification, isResident);
    if (destination) navigate(destination);
    else if (!notification.is_read && activeTab === 'unread') void loadNotifications();
  }

  async function handleMarkAllRead() {
    if (isMarkingAll || unreadCount === 0) return;

    setIsMarkingAll(true);
    setError("");

    try {
      await markAllNotificationsRead();
      setNotifications((current) => current.map((item) => ({ ...item, is_read: true })));
      setNotificationCounts((current) => ({ ...current, unread: 0 }));
      markAllReadLocally();
      void refreshUnreadCount();
      if (activeTab === "unread") {
        setPage(1);
        setNotifications([]);
        setPagination((current) => ({ ...current, total: 0, total_pages: 0 }));
      }
    } catch (requestError) {
      setError(requestError.message || "Unable to mark notifications as read.");
    } finally {
      setIsMarkingAll(false);
    }
  }

  const tabCounts = {
    all: notificationCounts.all,
    unread: notificationCounts.unread,
    parcels: notificationCounts.parcels,
    disputes: notificationCounts.disputes
  };

  return (
    <ProtectedLayout profile={layoutProfile} pageActions={
      <button
        className="dispute-secondary-button notifications-mark-all"
        type="button"
        disabled={unreadCount === 0 || isMarkingAll}
        aria-busy={isMarkingAll}
        onClick={handleMarkAllRead}
      >
        <CheckCheck size={17} aria-hidden="true" />
        Mark All as Read
      </button>
    }>
      <section className="notifications-page compact-data-page animate-rise">
        <div className="notification-tabs accounts-tabs" role="tablist" aria-label="Notification filters">
          {tabs.map((tab) => (
            <button
              className={activeTab === tab.key ? "active" : ""}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => handleTabChange(tab.key)}
              key={tab.key}
            >
              <tab.icon size={16} aria-hidden="true" />{tab.label}
              <span>{tabCounts[tab.key]}</span>
            </button>
          ))}
        </div>

        {error && <RequestError message={error} onRetry={loadNotifications} />}

        <div className="notification-list compact-table-frame">
        {isLoading ? (
          <div className="notifications-state">
            <LoadingSkeleton label="Loading notifications" variant="rows" />
          </div>
        ) : visibleNotifications.length === 0 ? (
          <div className="notifications-state empty illustrated-empty-state">
            <img className="notifications-empty-art" src={notificationsEmptyArt} alt="" />
            <strong className="illustrated-empty-title">{EMPTY_COPY[activeTab].title}</strong>
            <p className="illustrated-empty-description">{EMPTY_COPY[activeTab].description}</p>
          </div>
        ) : (
          <>
            {groups.map((group) => (
              <section className="notification-group" key={group.label}>
                <h2>{group.label}</h2>
                {group.items.map((notification) => (
                  <button
                    className={`notification-row ${notification.is_read ? "read" : "unread"}`}
                    type="button"
                    onClick={() => handleNotificationClick(notification)}
                    key={notification.notification_id}
                  >
                    <NotificationIcon type={notification.type} />
                    <span className="notification-copy">
                      <span className="notification-title-line">
                        <strong>{notification.title}</strong>
                        {!notification.is_read && <i aria-label="Unread notification" />}
                      </span>
                      <span>{notification.message}</span>
                    </span>
                    <time dateTime={notification.created_at}>{relativeTimestamp(notification.created_at)}</time>
                  </button>
                ))}
              </section>
            ))}
          </>
        )}

        <CompactTablePagination pagination={pagination} page={page} pageSize={pageSize} shown={isLoading ? 0 : visibleNotifications.length}
          loading={isLoading} onPage={setPage} onPageSize={value => { setPageSize(value); setPage(1); }} label="Notification pages" />
        </div>
      </section>
    </ProtectedLayout>
  );
}
