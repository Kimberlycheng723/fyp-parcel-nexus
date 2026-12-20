import { ModalBackdrop } from '../common/ModalBackdrop.jsx';
import logoutArt from '../../assets/logout-confirm.png';
import {
  Package,
  ScanSearch,
  House,
  ClipboardList,
  Gauge,
  Settings,
  Users,
  AlertCircle,
  Menu,
  X
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useAuth } from "../../context/AuthContext.jsx";
import { useResidentNotifications } from "../../context/ResidentNotificationContext.jsx";
import { getCurrentPath, navigate } from "../../utils/navigation.js";
import { workspacePageTitle } from "../../utils/workspaceHeader.js";
import { WorkspaceHeader } from './WorkspaceHeader.jsx';
import { useSidebarIndicator } from '../../hooks/useSidebarIndicator.js';
import { useWorkspaceTheme } from '../../hooks/useWorkspaceTheme.js';
import { AccountSettingsModal } from '../account/AccountSettingsModal.jsx';

const ROLE_LABELS = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  GUARD: "Guard",
  RESIDENT: "Resident"
};

const MENU_GROUPS = {
  SUPER_ADMIN: [
    {
      label: "Directory",
      items: [
        { key: "accounts", label: "Accounts", icon: Users, path: "/accounts" },
        { key: "audit-log", label: "Audit Trail", icon: ClipboardList, path: "/audit-logs" }
      ]
    }
  ],
  ADMIN: [
    {
      label: "Operations",
      items: [
        { key: "dashboard", label: "Dashboard", icon: Gauge, path: "/dashboard" },
        { key: "parcels", label: "Parcels", icon: Package, path: "/parcels" },
        { key: "parcel-lens", label: "Parcel Lens", icon: ScanSearch, path: "/parcel-lens" },
        { key: "disputes", label: "Issues", icon: AlertCircle, path: "/issues" }
      ]
    },
    {
      label: "Directory",
      items: [
        { key: "accounts", label: "Accounts", icon: Users, path: "/accounts" }
      ]
    },
    {
      label: "Insight",
      items: [
        { key: "audit-log", label: "Audit Trail", icon: ClipboardList, path: "/audit-logs" }
      ]
    },
    {
      label: "System",
      items: [
        { key: "settings", label: "System Configuration", icon: Settings, path: "/settings" }
      ]
    }
  ],
  GUARD: [
    {
      label: "Operations",
      items: [
        { key: "dashboard", label: "Dashboard", icon: Gauge, path: "/dashboard" },
        { key: "parcels", label: "Parcels", icon: Package, path: "/parcels" },
        { key: "parcel-lens", label: "Parcel Lens", icon: ScanSearch, path: "/parcel-lens" },
        { key: "disputes", label: "Issues", icon: AlertCircle, path: "/issues" }
      ]
    },
    {
      label: "Insight",
      items: [
        { key: "audit-log", label: "Audit Trail", icon: ClipboardList, path: "/audit-logs" }
      ]
    }
  ],
  RESIDENT: [
    {
      label: "Operations",
      items: [
        { key: "dashboard", label: "Home", icon: House, path: "/dashboard" },
        { key: 'disputes', label: 'Issues', icon: AlertCircle, path: '/issues' }
      ]
    }
  ]
};

export function ProtectedLayout({ profile, children, dashboardVariant = false, pageHeading = true, pageActions, bottomBar, showTopBar = true }) {
  const { logout, user } = useAuth();
  const { unreadCount } = useResidentNotifications();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTarget, setSettingsTarget] = useState({ section: 'profile', sessions: false });
  const settingsReturnFocus = useRef(null);
  const [isRailCollapsed, setIsRailCollapsed] = useState(() => {
    try { return sessionStorage.getItem('parcel_nexus_rail') === 'collapsed'; } catch { return false; }
  });
  const navRef = useRef(null);
  const workspaceRef = useRef(null), railToggleRef = useRef(null), railPosition = useRef(null);
  useLayoutEffect(() => {
    const before = railPosition.current;
    railPosition.current = null;
    if (!before || matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const animations = [workspaceRef.current, railToggleRef.current].map((node, index) => {
      const after = node.getBoundingClientRect();
      return node.animate([{ transform: `translateX(${before[index].left - after.left}px)`, ...(index ? {} : { opacity: .92 }) }, { transform: "translateX(0)", ...(index ? {} : { opacity: 1 }) }], { duration: 280, easing: "cubic-bezier(.22,1,.36,1)" });
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [isRailCollapsed]);
  const sidebarUser = profile || user || {};
  const [theme, setTheme] = useWorkspaceTheme(sidebarUser.user_id || user?.user_id);
  const role = sidebarUser?.role || "ACCOUNT";
  const roleLabel = ROLE_LABELS[role] || role.replace("_", " ");
  const menuGroups = MENU_GROUPS[role] || [];
  const hasFlatNavigation = ["SUPER_ADMIN", "ADMIN", "GUARD", "RESIDENT"].includes(role);
  const currentPath = getCurrentPath();
  useEffect(() => {
    function openRequested() {
      const url = new URL(window.location.href), section = url.searchParams.get('account_settings');
      if (!['profile', 'security'].includes(section) || !['ADMIN', 'GUARD', 'RESIDENT', 'SUPER_ADMIN'].includes(role)) return false;
      settingsReturnFocus.current = workspaceRef.current?.querySelector('.workspace-profile-trigger');
      setSettingsTarget({ section, sessions: section === 'security' && url.searchParams.get('active_sessions') === '1' });
      setIsSettingsOpen(true);
      url.searchParams.delete('account_settings'); url.searchParams.delete('active_sessions');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      return true;
    }
    openRequested();
    const routeChanged = () => { if (getCurrentPath() !== currentPath || !openRequested()) setIsSettingsOpen(false); };
    window.addEventListener('popstate', routeChanged);
    return () => window.removeEventListener('popstate', routeChanged);
  }, [role, currentPath]);
  useSidebarIndicator(navRef, { path: currentPath, role, collapsed: isRailCollapsed, open: isSidebarOpen });
  useEffect(() => {
    try { sessionStorage.setItem('parcel_nexus_rail', isRailCollapsed ? 'collapsed' : 'expanded'); } catch { /* Storage is optional for navigation. */ }
  }, [isRailCollapsed]);

  useEffect(() => {
    function closeSidebarOnEscape(event) {
      if (event.key === "Escape") {
        setIsSidebarOpen(false);
      }
    }

    document.addEventListener("keydown", closeSidebarOnEscape);
    return () => document.removeEventListener("keydown", closeSidebarOnEscape);
  }, []);

  function handleNavigate(path) {
    if (path) {
      navigate(path, path === '/settings' && currentPath !== '/settings' && currentPath !== '/parcel-rooms'
        ? { fromSystemConfigurationMenu: true } : undefined);
      setIsSidebarOpen(false);
    }
  }

  function handleLogout() {
    setIsSidebarOpen(false);
    setIsLogoutModalOpen(true);
  }

  async function confirmLogout() {
    setIsLogoutModalOpen(false);
    logout();
  }

  function isMenuItemActive(item) {
    return item.path === currentPath
      || (item.path === "/parcels" && currentPath.startsWith("/parcels"))
      || (item.path === "/issues" && currentPath.startsWith("/issues"))
      || (item.path === "/settings" && currentPath === "/parcel-rooms");
  }

  function renderMenuItem(item) {
    const Icon = item.icon;
    const isActive = isMenuItemActive(item);
    return (
      <button
        type="button"
        className={`nav-item ${isActive ? "active" : ""} ${item.muted ? "is-muted" : ""}`}
        title={item.title || item.label}
        aria-current={isActive ? 'page' : undefined}
        onClick={() => handleNavigate(item.path)}
        key={item.key}
      >
        <Icon size={18} /> {item.label}
        {item.count && (
          <span className={`nav-count ${item.darkCount ? "dark" : ""}`}>{item.count}</span>
        )}
      </button>
    );
  }

  return (
    <main className={`app-shell parcel-workspace-shell${dashboardVariant ? " admin-dashboard-shell" : ""}${isRailCollapsed ? " workspace-rail-collapsed" : ""}`}>
      <button
        className={`sidebar-scrim ${isSidebarOpen ? "show" : ""}`}
        type="button"
        aria-label="Close menu"
        onClick={() => setIsSidebarOpen(false)}
      />

      <aside className={`sidebar ${isSidebarOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <strong>
            <button ref={railToggleRef} type="button" className="workspace-rail-toggle"
              aria-label={isRailCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={isRailCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-controls="workspace-sidebar-navigation"
              aria-expanded={!isRailCollapsed} onClick={(event) => {
                if (event.detail) railPosition.current = [workspaceRef.current.getBoundingClientRect(), railToggleRef.current.getBoundingClientRect()];
                setIsRailCollapsed((value) => !value);
              }}><Menu size={22} aria-hidden="true" /></button>
          </strong>
          <button className="sidebar-close-button" type="button" onClick={() => setIsSidebarOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>


        <nav ref={navRef} id="workspace-sidebar-navigation" className="sidebar-nav" aria-label="Main navigation">
          <span className="liquid-nav-indicator" aria-hidden="true" hidden />
          {hasFlatNavigation ? menuGroups.flatMap((group) => group.items).map(renderMenuItem) : menuGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p>{group.label}</p>
              {group.items.map(renderMenuItem)}
            </div>
          ))}

          {!hasFlatNavigation && <div className="nav-group">
            <p>Account</p>
          </div>}
        </nav>

      </aside>

      <section ref={workspaceRef} className="workspace">
        {showTopBar && <WorkspaceHeader path={currentPath} role={role} unreadCount={unreadCount} onOpenMenu={() => setIsSidebarOpen(true)}
          theme={theme} onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          profile={sidebarUser} roleLabel={roleLabel} onLogout={handleLogout}
          onOpenSettings={element => { settingsReturnFocus.current = element; setSettingsTarget({ section: 'profile', sessions: false }); setIsSettingsOpen(true); }} />}
        <div className={'workspace-page-content' + (dashboardVariant ? ' is-dashboard' : '')}>
          {pageHeading && currentPath !== '/dashboard' && <header className="workspace-page-heading">
            <h1>{workspacePageTitle(currentPath, role)}</h1>
            {pageActions && <div className="workspace-page-heading-actions">{pageActions}</div>}
          </header>}
          {children}
        </div>
      </section>

      {bottomBar}
      {isSettingsOpen && <AccountSettingsModal key={settingsTarget.section} initialSection={settingsTarget.section} focusActiveSessions={settingsTarget.sessions} returnFocus={settingsReturnFocus.current} onClose={() => setIsSettingsOpen(false)} />}
      {isLogoutModalOpen && (
        <ModalBackdrop className="modal-backdrop logout-modal-backdrop" onClose={() => setIsLogoutModalOpen(false)}>
          <section className="logout-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="logout-confirm-title">
            <img className="logout-confirm-art" src={logoutArt} alt="" />
            <h2 id="logout-confirm-title">Are you sure you want to sign out?</h2>
            <div className="logout-confirm-actions">
              <button className="secondary-button" type="button" onClick={() => setIsLogoutModalOpen(false)}>
                Cancel
              </button>
              <button className="danger-confirm-button" type="button" onClick={confirmLogout}>
                Sign Out
              </button>
            </div>
          </section>
        </ModalBackdrop>
      )}
    </main>
  );
}
