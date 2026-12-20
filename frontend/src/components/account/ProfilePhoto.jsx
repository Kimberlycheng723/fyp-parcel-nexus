import { ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { residentAvatarInitial } from '../../../../backend/shared/residentAvatar.mjs';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { ProfilePhotoCropDialog } from './ProfilePhotoCropDialog.jsx';
import { useProfilePhoto } from '../../hooks/useProfilePhoto.js';
import { isIssuePhoto, ISSUE_PHOTO_ACCEPT, PHOTO_FORMATS } from '../../utils/issuePhotoFormats.js';

export function ProfileAvatar({ profile, className = '', fallback }) {
  const { token, user } = useAuth();
  const owner = user?.user_id === profile?.user_id ? user : profile;
  const url = useProfilePhoto(owner?.profile_photo_updated_at ? '/profile/photo' : null, owner?.profile_photo_updated_at, token);
  const [failed, setFailed] = useState('');
  const initials = fallback || [profile?.first_name, profile?.last_name].filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase() || 'U';
  return <span className={`account-avatar ${className}`} aria-hidden="true">{url && failed !== url
    ? <img src={url} alt="" onError={() => setFailed(url)} />
    : owner?.role === 'RESIDENT' ? residentAvatarInitial(owner.email) : initials}</span>;
}

export function ProfilePhoto({ profile, onUpdated, panel = false, overview = false, onBusyChange }) {
  const { refreshUser, user } = useAuth();
  const input = useRef(null), alive = useRef(true);
  const editButton = useRef(null), menu = useRef(null);
  const headingId = useId();
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(' ');
  const name = overview ? fullName || profile.unit?.full_unit_code || profile.unit_full_code || 'Account' : profile.role === 'RESIDENT' ? profile.unit?.full_unit_code || profile.unit_full_code || 'Resident' : fullName;
  const hasPhoto = Boolean((user?.user_id === profile.user_id ? user : profile)?.profile_photo_updated_at);
  // Keep menu actions inside the owning dialog's outside-click boundary.
  const menuHost = input.current?.closest('dialog, [aria-modal="true"]') || document.body;
  useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false); }, [busy, onBusyChange]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!menuOpen) return undefined;
    menu.current?.showPopover();
    menu.current?.querySelector('button')?.focus();
    const dismiss = () => { menu.current?.hidePopover(); setMenuOpen(false); };
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => { window.removeEventListener('resize', dismiss); window.removeEventListener('scroll', dismiss, true); };
  }, [menuOpen]);
  function dismissMenu(restoreFocus = true) {
    menu.current?.hidePopover(); setMenuOpen(false);
    if (restoreFocus) editButton.current?.focus({ preventScroll: true });
  }
  function editPhoto() {
    if (!hasPhoto) { input.current?.click(); return; }
    if (menuOpen) { dismissMenu(); return; }
    const box = editButton.current.getBoundingClientRect();
    setMenuPosition({ left: Math.max(8, Math.min(box.right - 184, innerWidth - 192)), top: Math.max(8, Math.min(box.bottom + 8, innerHeight - 108)) });
    setMenuOpen(true);
  }
  async function removePhoto() {
    if (busy) return;
    dismissMenu(); setBusy(true); setError('');
    try {
      const result = await apiRequest('/profile/photo', { method: 'DELETE' });
      if (!alive.current) return;
      onUpdated?.(result.profile); await refreshUser();
    } catch (requestError) { if (alive.current) setError(requestError.message || 'Photo could not be removed. Please try again.'); }
    finally { if (alive.current) setBusy(false); }
  }
  async function save(file) {
    if (busy || !file) return;
    if (!isIssuePhoto(file) || !file.size || file.size > 5 * 1024 * 1024) { setError(`Choose a ${PHOTO_FORMATS} photo up to 5 MB.`); return; }
    setBusy(true); setError('');
    try {
      const body = new FormData(); body.append('photo', file);
      const result = await apiRequest('/profile/photo', { method: 'PUT', body });
      if (!alive.current) return;
      onUpdated?.(result.profile); setSelectedPhoto(null); await refreshUser();
    } catch (requestError) { if (alive.current) setError(requestError.message || 'Photo could not be uploaded.'); }
    finally { if (alive.current) setBusy(false); }
  }
  return <section className={`account-photo-section${panel ? ' is-profile-panel' : ''}${overview ? ' is-overview-photo' : ''}`} aria-labelledby={headingId}>
    <div><h2 id={headingId}>Profile Photo</h2></div>
    <div className="account-photo-controls"><div className="profile-photo-preview"><ProfileAvatar profile={profile} className="account-avatar-large" />
      {panel && <button ref={editButton} type="button" className="profile-camera-button" aria-label="Edit profile photo" title="Edit profile photo" aria-haspopup={hasPhoto ? 'menu' : undefined} aria-expanded={hasPhoto ? menuOpen : undefined} aria-controls={hasPhoto ? menuId : undefined} disabled={busy} onClick={editPhoto}><Pencil size={17} aria-hidden="true" /></button>}
      </div>
      <input ref={input} type="file" accept={ISSUE_PHOTO_ACCEPT} aria-label="Upload profile photo" hidden onChange={event => {
        const file = event.target.files[0]; event.target.value = '';
        if (!file || busy) return;
        setError('');
        if (!isIssuePhoto(file) || !file.size || file.size > 5 * 1024 * 1024) { setError(`Choose a ${PHOTO_FORMATS} photo up to 5 MB.`); return; }
        setSelectedPhoto(file);
      }} />
      <div className="profile-photo-information">{panel && <div className="profile-photo-identity"><strong>{name}</strong><span>{profile.email}</span></div>}<button type="button" className="dispute-secondary-button profile-change-photo" aria-busy={busy} disabled={busy} onClick={() => input.current?.click()}>{!panel && <Pencil size={16} aria-hidden="true" />}{panel ? 'Change Photo' : 'Upload Photo'}</button></div>
    </div>
    {error && <p className="account-error" role="alert">{error}</p>}
    {menuOpen && createPortal(<div ref={menu} id={menuId} popover="auto" className="profile-photo-menu workspace-theme-surface" role="menu" aria-label="Profile photo options" style={menuPosition} onToggle={event => { if (event.newState === 'closed') setMenuOpen(false); }} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismissMenu(); }
      else if (event.key === 'Tab') dismissMenu();
      else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const items = [...menu.current.querySelectorAll('button')], current = items.indexOf(document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }
    }}>
      <button type="button" role="menuitem" onClick={() => { dismissMenu(); input.current?.click(); }}><ImagePlus size={16} aria-hidden="true" />Change Photo</button>
      <button type="button" role="menuitem" className="profile-photo-menu-remove" onClick={removePhoto}><Trash2 size={16} aria-hidden="true" />Remove Photo</button>
    </div>, menuHost)}
    {selectedPhoto && <ProfilePhotoCropDialog file={selectedPhoto} busy={busy} uploadError={error} onCancel={() => { setSelectedPhoto(null); setError(''); }} onSave={save} />}
  </section>;
}
