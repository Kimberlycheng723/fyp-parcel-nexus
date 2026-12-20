import { Bell, Building2, CircleHelp, LogOut, Menu, Moon, Settings, Sun, User } from 'lucide-react';
import { ProfileAvatar } from '../account/ProfilePhoto.jsx';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../../utils/navigation.js';
import { workspacePageTitle } from '../../utils/workspaceHeader.js';
import { useCondominiumInformation } from '../../context/CondominiumInformationContext.jsx';

function profileName(profile, roleLabel) {
  const fullName = `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim();
  return fullName || profile?.email || roleLabel || 'User';
}

function profileInitials(profile, roleLabel) {
  return profileName(profile, roleLabel)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function WorkspaceHeader({
  path,
  role,
  unreadCount = 0,
  onOpenMenu,
  theme = 'light',
  onToggleTheme,
  profile,
  roleLabel,
  onLogout,
  onOpenSettings,
  residenceName,
}) {
  const { information } = useCondominiumInformation();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRootRef = useRef(null);
  const profileMenuRef = useRef(null);
  const profileTriggerRef = useRef(null);
  const profileOpenedByKeyboard = useRef(false);
  const name = role === 'RESIDENT'
    ? profile?.unit?.full_unit_code || profile?.unit_full_code || profile?.unit?.unit_number || 'Unit not assigned'
    : profileName(profile, roleLabel);

  useEffect(() => {
    setIsProfileMenuOpen(false);
  }, [path]);

  useEffect(() => {
    if (!isProfileMenuOpen) return undefined;
    // Move focus into the menu only when it was opened with the keyboard, so a mouse click shows no focus ring.
    const frame = profileOpenedByKeyboard.current ? requestAnimationFrame(() => profileMenuRef.current?.querySelector('[role="menuitem"]')?.focus()) : 0;
    const closeOnPointerDown = (event) => {
      if (!profileMenuRootRef.current?.contains(event.target)) setIsProfileMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false);
        profileTriggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isProfileMenuOpen]);

  return <header className="workspace-topbar" role="banner" aria-label="Page header">
    <button type="button" className="workspace-menu-button" onClick={onOpenMenu} aria-label="Open menu"><Menu size={20} /></button>
    <div className="workspace-page-identity">
      <Building2 size={21} strokeWidth={1.5} aria-hidden="true" />
      <span className="workspace-residence-name">{residenceName ?? information.name}</span>
      {path === '/dashboard' && <h1 className="sr-only">{workspacePageTitle(path)}</h1>}
    </div>

    <div className="workspace-header-actions">
      <button type="button" className="workspace-help" aria-label="Help & Contact"
        title="Help & Contact" onClick={() => navigate('/help', { informationReturnTo: window.location.pathname + window.location.search + window.location.hash })}><CircleHelp size={19} aria-hidden="true" /></button>
      <button type="button" className="workspace-theme-toggle" role="switch" aria-label="Dark mode"
        aria-checked={theme === 'dark'} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={onToggleTheme}>
        {theme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
      </button>
      <button type="button" className="workspace-notifications" title="Notifications"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'} onClick={() => navigate('/notifications')}>
        <Bell size={19} />{unreadCount > 0 && <span className="workspace-notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      <div className="workspace-profile-menu-root" ref={profileMenuRootRef}>
        <button ref={profileTriggerRef} type="button" className="workspace-profile-trigger" aria-haspopup="menu"
          aria-expanded={isProfileMenuOpen} aria-label={`Open profile menu for ${name}`}
          title={name} onClick={(event) => { profileOpenedByKeyboard.current = event.detail === 0; setIsProfileMenuOpen((value) => !value); }}>
          <ProfileAvatar profile={profile} className="workspace-profile-avatar" fallback={profileInitials(profile, roleLabel)} />
        </button>
        {isProfileMenuOpen && <div ref={profileMenuRef} className="workspace-profile-menu" role="menu" aria-label="Profile menu">
          <div className="workspace-profile-summary">
            <strong>{name}</strong>
            <span>{profile?.email || roleLabel}</span>
          </div>
          {!['SUPER_ADMIN', 'ADMIN', 'RESIDENT', 'GUARD'].includes(profile?.role) && <button type="button" role="menuitem" onClick={() => {
            setIsProfileMenuOpen(false);
            navigate('/profile');
          }}><User size={17} aria-hidden="true" /> Profile</button>}
          {['SUPER_ADMIN', 'ADMIN', 'RESIDENT', 'GUARD'].includes(profile?.role) && <button type="button" role="menuitem" onClick={() => { setIsProfileMenuOpen(false); onOpenSettings?.(profileTriggerRef.current); }}><Settings size={17} aria-hidden="true" />Settings</button>}
          <button type="button" role="menuitem" className="danger" onClick={() => {
            setIsProfileMenuOpen(false);
            onLogout?.();
          }}><LogOut size={17} aria-hidden="true" /> Sign Out</button>
        </div>}
      </div>
    </div>
  </header>;
}
