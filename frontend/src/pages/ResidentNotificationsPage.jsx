import { RequestError } from '../components/common/RequestError.jsx';
import { NotificationIcon } from '../components/common/NotificationIcon.jsx';
import {
  CheckCheck,
  Clock3,
  Inbox,
  MessageSquare,
  Package,
  ShieldCheck
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import notificationsEmptyArt from '../assets/notifications-empty.png';

import { ProtectedLayout } from "../components/layout/ProtectedLayout.jsx";
import { CompactTablePagination } from '../components/common/CompactTablePagination.jsx';
import { LoadingSkeleton } from '../components/common/Spinner.jsx';
import { useAuth } from "../context/AuthContext.jsx";
import { useListSessionState } from '../hooks/useListSessionState.js';
import { useResidentNotifications } from "../context/ResidentNotificationContext.jsx";
import {
  getNotifications,
  getResidentParcelSummary,
  markAllNotificationsRead
} from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { notificationPath, PARCEL_NOTIFICATION_TYPES, SECURITY_NOTIFICATION_TYPES } from '../utils/notificationDestinations.js';

const PAGE_LIMIT = 10;
const TAB = {
  all: { key: "all", label: "All", icon: Inbox },
  unread: { key: "unread", label: "Unread", icon: Clock3 },
  parcels: { key: "parcels", label: "Parcels", icon: Package },
  disputes: { key: "disputes", label: "Issues", icon: MessageSquare },
  security: { key: "security", label: "Security", icon: ShieldCheck }
};
// Each role only sees tabs for notifications it can receive.
const TABS_BY_ROLE = {
  RESIDENT: [TAB.all, TAB.unread, TAB.parcels, TAB.disputes, TAB.security],
  ADMIN: [TAB.all, TAB.unread, TAB.disputes, TAB.security],
  GUARD: [TAB.all, TAB.unread, TAB.disputes, TAB.security],
  SUPER_ADMIN: [TAB.all, TAB.unread, TAB.security]
};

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

// Whole Malaysia calendar days between a date key and today.
function daysAgo(key) {
  const day = Date.parse(`${key}T00:00:00Z`);
  const today = Date.parse(`${localDateKey(Date.now())}T00:00:00Z`);
  return Number.isFinite(day) ? Math.round((today - day) / (24 * 60 * 60 * 1000)) : Infinity;
}

const monthHeading = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kuala_Lumpur", month: "long", year: "numeric" });

// Today, Yesterday, Last 7 days (2 to 6 days ago), then one heading per month, in Malaysia time.
function groupLabel(value) {
  const age = daysAgo(localDateKey(value));
  if (age <= 0) return "Today";
  if (age === 1) return "Yesterday";
  if (age < 7) return "Last 7 days";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Earlier" : monthHeading.format(date);
}

function matchesTab(notification, tab) {
  if (tab === "unread") return !notification.is_read;
  if (tab === "parcels") return PARCEL_NOTIFICATION_TYPES.has(notification.type);
  if (tab === "disputes") return notification.type === "DISPUTE_UPDATED";
  if (tab === "security") return SECURITY_NOTIFICATION_TYPES.has(notification.type);
  return true;
}

const EMPTY_COPY = {
  all: { title: 'No notifications yet', description: 'New notifications will appear here.' },
  unread: { title: 'You\u2019re all caught up', description: 'You\u2019ve read all your notifications.' },
  parcels: { title: 'No parcel notifications', description: 'Updates about your parcels will appear here.' },
  disputes: { title: 'No issue notifications', description: 'Updates about issues will appear here.' },
  security: { title: 'No security notifications', description: 'Sign-ins and account changes will appear here.' }
};

export function ResidentNotificationsPage() {
  const { user } = useAuth();
  const isResident = user?.role === "RESIDENT";
  const tabs = TABS_BY_ROLE[user?.role] || TABS_BY_ROLE.SUPER_ADMIN;
  const {
    latestNotification,
    readVersion,
    markAllReadLocally,
    markRead,
    refreshUnreadCount,
    unreadCount
  } = useResidentNotifications();
  const [storedTab, setActiveTab] = useListSessionState(user ? `${user.user_id}:${user.role}` : null, 'notifications:tab', 'all');
  const activeTab = tabs.some((tab) => tab.key === storedTab) ? storedTab : 'all';
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, total_pages: 0 });
  const [notificationCounts, setNotificationCounts] = useState({
    all: 0,
    unread: 0,
    parcels: 0,
    disputes: 0,
    security: 0
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useListSessionState(user ? `${user.user_id}:${user.role}` : null, 'notifications:page-size', PAGE_LIMIT);
  const [unit, setUnit] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(null);
  const loadedKey = useRef(null);
  const tabRefs = useRef([]);
  const lastNotification = useRef(latestNotification);
  const lastReadVersion = useRef(readVersion);

  const loadNotifications = useCallback(async ({ quiet = false } = {}) => {
    const key = `${activeTab}:${page}:${pageSize}`;
    const background = quiet && loadedKey.current === key;
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    if (!background) {
      setIsLoading(true);
      setError("");
    }

    try {
      const data = await getNotifications({
        page,
        limit: pageSize,
        unreadOnly: activeTab === "unread",
        category: ['parcels', 'disputes', 'security'].includes(activeTab) ? activeTab : undefined
      }, { signal: request.signal });
      if (request.signal.aborted) return;
      const lastPage = Math.max(1, Number(data.pagination?.total_pages) || 1);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setNotifications(data.notifications || []);
      setPagination(data.pagination || { page, limit: pageSize, total: 0, total_pages: 0 });
      setNotificationCounts(data.counts || { all: 0, unread: 0, parcels: 0, disputes: 0, security: 0 });
      loadedKey.current = key;
      setError("");
    } catch (requestError) {
      if (!request.signal.aborted && !background) setError(requestError.message || "Unable to load notifications.");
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
    void loadNotifications({ quiet: true });
  }, [latestNotification, loadNotifications]);

  // Notifications read in another tab or on another device.
  useEffect(() => {
    if (readVersion === lastReadVersion.current) return;
    lastReadVersion.current = readVersion;
    void loadNotifications({ quiet: true });
  }, [readVersion, loadNotifications]);

  const visibleNotifications = useMemo(
    () => notifications.filter((notification) => matchesTab(notification, activeTab)),
    [activeTab, notifications]
  );

  // The list is newest first, so groups keep the order they first appear in.
  const groups = (() => {
    const grouped = new Map();

    visibleNotifications.forEach((notification) => {
      const label = groupLabel(notification.created_at);
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label).push(notification);
    });

    return [...grouped].map(([label, items]) => ({ label, items }));
  })();

  const layoutProfile = isResident && unit
    ? { ...user, unit: { full_unit_code: unit.unit_full_code } }
    : user;

  function handleTabChange(tab) {
    setActiveTab(tab);
    setPage(1);
  }

  // Arrow keys, Home and End move between the filter tabs.
  function handleTabKey(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const last = tabs.length - 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowRight' ? (index === last ? 0 : index + 1) : (index === 0 ? last : index - 1);
    handleTabChange(tabs[next].key);
    tabRefs.current[next]?.focus();
  }

  // Relative times ("5 min ago") and the Today/Yesterday groups stay current while the page is open.
  const [, setClockTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((tick) => tick + 1), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  function handleNotificationClick(notification) {
    if (!notification.is_read) markRead([notification.notification_id]);
    const destination = notificationPath(notification, isResident);
    if (destination) navigate(destination);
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
    disputes: notificationCounts.disputes,
    security: notificationCounts.security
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
          {tabs.map((tab, index) => (
            <button
              ref={(element) => { tabRefs.current[index] = element; }}
              className={activeTab === tab.key ? "active" : ""}
              type="button"
              role="tab"
              id={`notification-tab-${tab.key}`}
              aria-selected={activeTab === tab.key}
              aria-controls="notification-tab-panel"
              tabIndex={activeTab === tab.key ? 0 : -1}
              onClick={() => handleTabChange(tab.key)}
              onKeyDown={(event) => handleTabKey(event, index)}
              key={tab.key}
            >
              <tab.icon size={16} aria-hidden="true" />{tab.label}
              <span>{tabCounts[tab.key]}</span>
            </button>
          ))}
        </div>

        {error && <RequestError message={error} onRetry={loadNotifications} />}

        <div className="notification-list compact-table-frame" id="notification-tab-panel" role="tabpanel" aria-labelledby={`notification-tab-${activeTab}`}>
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
                        {!notification.is_read && <><i aria-hidden="true" /><span className="sr-only">Unread</span></>}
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
