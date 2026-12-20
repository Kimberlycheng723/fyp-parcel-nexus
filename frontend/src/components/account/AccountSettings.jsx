import { LoadingSkeleton } from '../common/Spinner.jsx';
import { ArrowLeft, Bell, Check, ChevronRight, FileText, Laptop, LockKeyhole, Pencil, Shield, ShieldCheck, Smartphone, Tablet, UserRound, X } from 'lucide-react';
import logoutArt from '../../assets/logout-confirm.png';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { NotificationPreferences, ProfilePage } from '../../pages/ProfilePage.jsx';
import { useResendCooldown } from '../../hooks/useResendCooldown.js';
import { useSidebarIndicator } from '../../hooks/useSidebarIndicator.js';
import { apiRequest } from '../../services/api.js';
import { formatMalaysiaDate } from '../../utils/disputes.js';
import { accountDeviceActivity, accountDeviceSignIn, accountDeviceTitle } from '../../utils/accountDevices.js';
import { ProfilePhoto } from './ProfilePhoto.jsx';
import { EmailVerificationDialog } from './EmailVerificationDialog.jsx';
import { AuthFieldError } from '../common/AuthFieldError.jsx';
import { ModalBackdrop } from '../common/ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../../utils/unsavedChanges.js';

function SignOutAllDialog({ action, busy, error, onCancel, onConfirm }) {
  const root = useRef(null), cancel = useRef(null);
  const title = action.mode === 'OTHERS' ? 'Sign out of all other devices?' : 'Sign out this device?';
  const copy = action.mode === 'OTHERS' ? 'Other sessions for your account will be signed out. This device will stay signed in.'
    : `${accountDeviceTitle(action.session)} (${accountDeviceSignIn(action.session)}) will need to sign in again. This device will stay signed in.`;
  const label = action.mode === 'OTHERS' ? 'Sign Out of All Other Devices' : 'Sign Out Device';
  useEffect(() => {
    const previous = document.activeElement, shell = document.querySelector('.parcel-workspace-shell'), wasInert = shell?.inert;
    if (shell) shell.inert = true;
    cancel.current?.focus();
    return () => { if (shell) shell.inert = wasInert; if (previous?.isConnected) previous.focus(); };
  }, []);
  return createPortal(<ModalBackdrop className="modal-backdrop workspace-theme-surface account-confirm-backdrop" onClose={onCancel} disabled={busy}>
    <section ref={root} className="account-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sign-out-all-title" aria-describedby="sign-out-all-copy"
      onKeyDown={event => {
        if (event.key === 'Escape' && !busy) { event.stopPropagation(); onCancel(); }
        if (event.key === 'Tab') {
          const items = [...root.current.querySelectorAll('button:not(:disabled)')], first = items[0], last = items.at(-1);
          if (!first) { event.preventDefault(); return; }
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
      <img className="logout-confirm-art" src={logoutArt} alt="" />
      <h2 id="sign-out-all-title">{title}</h2>
      <p id="sign-out-all-copy">{copy}</p>
      {error && <p className="account-error" role="alert">{error}</p>}
      <div><button ref={cancel} type="button" className="dispute-secondary-button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="dispute-primary-button" aria-busy={busy} disabled={busy} onClick={onConfirm}>{label}</button></div>
    </section>
  </ModalBackdrop>, document.body);
}

export function AccountSettings({ onClose, initialSection = 'profile', focusActiveSessions = false }) {
  const { user } = useAuth();
  const [tab, setTab] = useState(initialSection);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)').matches);
  const [mobilePage, setMobilePage] = useState(initialSection !== 'profile');
  const [profileBusy, setProfileBusy] = useState(false);
  const pane = useRef(null);
  const pageTitle = useRef(null);
  const devicesHeading = useRef(null);
  const tabRefs = useRef([]);
  const tabsRef = useRef(null);
  useSidebarIndicator(tabsRef, { path: tab, role: user?.role, open: !isMobile, scope: 'settings', tablist: true });
  const [resetEmail, setResetEmail] = useState(''), [resetSending, setResetSending] = useState(false), [resetError, setResetError] = useState('');
  const resetRequest = useRef(false), resetButton = useRef(null), passwordHeading = useRef(null);
  const cooldown = useResendCooldown(60);
  const [sessions, setSessions] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [confirm, setConfirm] = useState(null), [busy, setBusy] = useState(false), [signOutError, setSignOutError] = useState('');
  const [renamingId, setRenamingId] = useState(null), [deviceName, setDeviceName] = useState(''), [renameSaving, setRenameSaving] = useState(false), [renameError, setRenameError] = useState('');
  const renameInput = useRef(null), renameTriggers = useRef(new Map()), renameRequest = useRef(false);
  const signingOut = useRef(false);
  const securityVisible = tab === 'security' && (!isMobile || mobilePage);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)');
    const update = () => setIsMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!isMobile) return undefined;
    const frame = requestAnimationFrame(() => {
      if (mobilePage) pageTitle.current?.focus({ preventScroll: true });
      else tabRefs.current.find(node => node?.dataset.section === tab)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isMobile, mobilePage, tab]);
  useEffect(() => {
    if (!securityVisible) return undefined;
    const controller = new AbortController(); setLoading(true); setError('');
    apiRequest('/auth/sessions', { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setSessions(result.sessions || []); })
      .catch(requestError => { if (!controller.signal.aborted) setError(requestError.message || 'Devices could not be loaded.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user.user_id, securityVisible, retry]);
  useEffect(() => {
    if (!focusActiveSessions || !securityVisible || loading) return undefined;
    const frame = requestAnimationFrame(() => { devicesHeading.current?.focus({ preventScroll: true }); devicesHeading.current?.scrollIntoView({ block: 'start' }); });
    return () => cancelAnimationFrame(frame);
  }, [focusActiveSessions, securityVisible, loading]);
  useEffect(() => {
    if (renamingId) { renameInput.current?.focus(); renameInput.current?.select(); }
  }, [renamingId]);
  function startRename(session) {
    setRenamingId(session.session_id); setDeviceName(accountDeviceTitle(session)); setRenameError('');
  }
  function finishRename(id) {
    setRenamingId(null); setRenameError('');
    requestAnimationFrame(() => renameTriggers.current.get(id)?.focus({ preventScroll: true }));
  }
  async function saveDeviceName(event, session) {
    event.preventDefault();
    if (renameRequest.current) return;
    const name = deviceName.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 60) { setRenameError('Enter a device name between 1 and 60 characters.'); renameInput.current?.focus(); return; }
    renameRequest.current = true; setRenameSaving(true); setRenameError('');
    try {
      const result = await apiRequest(`/auth/sessions/${session.session_id}`, { method: 'PATCH', body: { name } });
      setSessions(current => current.map(item => item.session_id === session.session_id ? { ...item, ...result.session } : item));
      finishRename(session.session_id);
    } catch (requestError) { setRenameError(requestError.message || 'Device name could not be saved. Please try again.'); }
    finally { renameRequest.current = false; setRenameSaving(false); }
  }
  async function sendResetLink() {
    if (resetRequest.current || cooldown.isCoolingDown) return;
    resetRequest.current = true; setResetSending(true); setResetError('');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      const result = await apiRequest('/profile/password-reset/request', { method: 'POST', body: {}, signal: controller.signal });
      if (controller.signal.aborted) throw controller.signal.reason;
      setResetEmail(result.email); cooldown.startCooldown();
    } catch (requestError) {
      setResetError(controller.signal.aborted ? 'Could not confirm that the reset link was sent. Check your inbox before trying again.'
        : requestError.message || 'Reset link could not be sent. Please try again.');
    } finally {
      window.clearTimeout(timeout);
      resetRequest.current = false; setResetSending(false);
    }
  }
  async function signOutAll() {
    if (signingOut.current) return;
    signingOut.current = true; setBusy(true); setSignOutError('');
    try {
      const mode = confirm.mode;
      await (mode === 'DEVICE' ? apiRequest(`/auth/sessions/${confirm.session.session_id}`, { method: 'DELETE' })
        : apiRequest('/auth/logout-others', { method: 'POST', body: {} }));
      setSessions(current => current.filter(session => mode === 'OTHERS' ? session.is_current : session.session_id !== confirm.session.session_id));
      setConfirm(null);
    } catch (requestError) { setSignOutError(requestError.message || 'Unable to sign out. Please try again.'); }
    finally { signingOut.current = false; setBusy(false); }
  }
  function ask(mode, session) { setRenamingId(null); setSignOutError(''); setConfirm({ mode, session }); }
  const others = sessions.filter(session => !session.is_current);
  const tabs = [{ key: 'profile', label: 'My Profile', icon: UserRound, description: 'Manage your personal information and contact details.' }, { key: 'security', label: 'Security', icon: ShieldCheck, description: 'Manage your password and signed-in devices.' }, { key: 'notifications', label: 'Notifications', icon: Bell, description: user?.role === 'SUPER_ADMIN' ? 'Choose how account and security updates reach you.' : 'Choose how parcel and issue updates reach you.' }];
  function changeTab(key) { if (renameRequest.current || (key !== tab && blockUnsavedDismissal(pane.current))) return; setRenamingId(null); setTab(key); if (isMobile) setMobilePage(true); pane.current?.scrollTo({ top: 0 }); }
  function navigateTabs(event, index) {
    if (isMobile || !['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (['ArrowDown','ArrowRight'].includes(event.key) ? 1 : -1) + tabs.length) % tabs.length;
    changeTab(tabs[next].key); tabRefs.current[next]?.focus();
  }
  const closeButton = onClose && <button type="button" className="account-settings-close" aria-label={isMobile ? 'Back to previous page' : 'Close settings'} title={isMobile ? 'Back to previous page' : 'Close settings'} disabled={busy || profileBusy || resetSending || renameSaving} onClick={onClose}>{isMobile ? <ArrowLeft size={21} aria-hidden="true" /> : <X size={21} aria-hidden="true" />}</button>;
  return <div className="account-settings-page account-settings-redesign" aria-busy={busy || profileBusy || resetSending || renameSaving}>
    <aside className="account-settings-sidebar" hidden={isMobile && mobilePage}>
    {isMobile && <><header className="account-settings-menu-header">{closeButton}</header>
      <div className="account-settings-overview"><ProfilePhoto profile={user} panel overview onBusyChange={setProfileBusy} /></div></>}
    <div role={isMobile ? 'navigation' : 'tablist'} aria-label="Account settings" aria-orientation={isMobile ? undefined : 'vertical'}>
    <div className="account-settings-tabs" ref={tabsRef}>{!isMobile && <span className="liquid-nav-indicator" aria-hidden="true" hidden />}{tabs.map(({ key, label, icon: Icon }, index) => <button key={key} ref={node => { tabRefs.current[index] = node; }} data-section={key} data-settings-entry type="button" role={isMobile ? undefined : 'tab'} id={`account-tab-${key}`} aria-controls={`account-panel-${key}`} aria-selected={isMobile ? undefined : tab === key} tabIndex={isMobile || tab === key ? 0 : -1}
      onClick={() => changeTab(key)} onKeyDown={event => navigateTabs(event, index)}><span className="account-settings-nav-symbol"><Icon size={19} aria-hidden="true" /></span><span>{label}</span>{isMobile && <ChevronRight className="account-settings-menu-chevron" size={18} aria-hidden="true" />}</button>)}</div></div>
    <div className="account-settings-policy-links">
      <a className="account-settings-policy-link" href="/privacy?returnTo=%2Fprofile">
        <span className="account-settings-nav-symbol"><Shield size={19} aria-hidden="true" /></span>
        Privacy Notice
      </a>
      <a className="account-settings-policy-link" href="/terms?returnTo=%2Fprofile">
        <span className="account-settings-nav-symbol"><FileText size={19} aria-hidden="true" /></span>
        Terms of Use
      </a>
    </div>
    </aside>
    <div ref={pane} className="account-settings-pane" hidden={isMobile && !mobilePage}><header className={`account-settings-pane-header${tab === 'profile' ? ' is-profile-header' : ''}`}><div className="account-settings-page-title">{isMobile && <button type="button" className="account-settings-close" aria-label="Back to settings" title="Back to settings" disabled={busy || profileBusy || resetSending || renameSaving} onClick={() => { if (blockUnsavedDismissal(pane.current)) return; setRenamingId(null); setMobilePage(false); }}><ArrowLeft size={21} aria-hidden="true" /></button>}<div><h2 ref={pageTitle} tabIndex={-1}>{tabs.find(item => item.key === tab).label}</h2><p className="account-settings-profile-description">{tabs.find(item => item.key === tab).description}</p></div></div>{closeButton}</header>
    <div className="account-settings-panels">
    <div role="tabpanel" id="account-panel-profile" aria-labelledby="account-tab-profile" hidden={tab !== 'profile'}><ProfilePage embedded active={tab === 'profile' && (!isMobile || mobilePage)} onCancel={isMobile ? () => setMobilePage(false) : undefined} onBusyChange={setProfileBusy} /></div>
    <section className="account-settings-section account-security-panel" id="account-panel-security" role="tabpanel" aria-labelledby="account-tab-security" hidden={tab !== 'security'}>
      <header className="account-security-heading"><h2>Security</h2></header>
      <div className="account-setting-body"><div className="account-setting-command"><span className="account-security-symbol"><LockKeyhole size={20} aria-hidden="true" /></span><div><h3 ref={passwordHeading} tabIndex={-1}>Reset Password</h3><p>A reset link will be sent to your registered email.</p></div>
        <button ref={resetButton} type="button" className="dispute-secondary-button" aria-busy={resetSending} disabled={resetSending || cooldown.isCoolingDown} aria-describedby={resetError ? 'account-reset-error' : undefined} onClick={sendResetLink}>{cooldown.isCoolingDown ? `Resend in ${cooldown.secondsRemaining}s` : 'Send Reset Link'}</button></div>
        <AuthFieldError id="account-reset-error" message={resetError} />
        <section className="account-devices-section" aria-labelledby="active-devices-heading"><div className="account-devices-heading"><div><h3 ref={devicesHeading} tabIndex={-1} id="active-devices-heading">Active Devices</h3><p>Devices signed in to your account.</p></div></div>
        {loading ? <LoadingSkeleton label="Loading devices" variant="rows" /> : error ? <p className="account-error" role="alert">{error}<button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>
          : sessions.length ? <ul className="account-device-list">{sessions.map(session => {
            const Icon = session.device_type === 'PHONE' ? Smartphone : session.device_type === 'TABLET' ? Tablet : Laptop;
            return <li key={session.session_id}><span className="account-device-symbol"><Icon size={23} aria-hidden="true" /></span><div>
              {renamingId === session.session_id ? <form className="account-device-rename" data-unsaved-changes={deviceName !== accountDeviceTitle(session)} data-unsaved-busy={renameSaving} onSubmit={event => saveDeviceName(event, session)} onKeyDown={event => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!renameSaving) finishRename(session.session_id); }
              }}><div className="account-device-rename-controls"><input ref={renameInput} aria-label="Device name" maxLength={60} value={deviceName} disabled={renameSaving} aria-invalid={Boolean(renameError)} aria-describedby={renameError ? `device-name-error-${session.session_id}` : undefined} onChange={event => { setDeviceName(event.target.value); setRenameError(''); }} />
                <button data-unsaved-save type="submit" className="account-device-edit" aria-label="Save device name" title="Save device name" disabled={renameSaving}><Check size={16} aria-hidden="true" /></button>
                <button type="button" className="account-device-edit" aria-label="Cancel renaming" title="Cancel renaming" disabled={renameSaving} onClick={() => finishRename(session.session_id)}><X size={16} aria-hidden="true" /></button></div>
                <AuthFieldError id={`device-name-error-${session.session_id}`} message={renameError} /></form>
                : <div className="account-device-title"><div className="account-device-name"><strong>{accountDeviceTitle(session)}</strong><button ref={node => { if (node) renameTriggers.current.set(session.session_id, node); else renameTriggers.current.delete(session.session_id); }} type="button" className="account-device-edit" aria-label={`Rename ${accountDeviceTitle(session)}`} title="Rename device" disabled={busy || renameSaving} onClick={() => startRename(session)}><Pencil size={14} aria-hidden="true" /></button></div>{session.is_current && !isMobile && <span className="account-current-device">This device</span>}</div>}
              <small className="account-device-meta" title={`Last active ${formatMalaysiaDate(session.last_seen_at, { hour: '2-digit', minute: '2-digit' })}`}><time dateTime={session.created_at}>{accountDeviceSignIn(session)}</time><span aria-hidden="true"> · </span>{accountDeviceActivity(session)}</small></div>
              {session.is_current ? isMobile && <span className="account-device-current-action"><span className="account-current-device">This device</span></span> : <button type="button" className="dispute-secondary-button account-device-signout" disabled={busy || renameSaving} aria-label={`Sign out ${accountDeviceTitle(session)}, ${accountDeviceSignIn(session)}`} onClick={() => ask('DEVICE', session)}>Sign Out</button>}</li>;
          })}</ul> : <p className="account-muted">No active devices found.</p>}
        <div className="account-device-footer"><p>Keep this device signed in and sign out your other sessions.</p><button type="button" className="account-signout-others" disabled={busy || renameSaving || loading || Boolean(error) || !others.length} onClick={() => ask('OTHERS')}>Sign Out of All Other Devices</button></div>
        </section>
      </div>
    </section>
    <div role="tabpanel" id="account-panel-notifications" aria-labelledby="account-tab-notifications" hidden={tab !== 'notifications'}><NotificationPreferences role={user.role} /></div>
    </div></div>
    {resetEmail && <EmailVerificationDialog email={resetEmail} purpose="password-reset" returnFocus={resetButton.current} fallbackFocus={passwordHeading.current} onClose={() => setResetEmail('')} />}
    {confirm && <SignOutAllDialog action={confirm} busy={busy} error={signOutError} onCancel={() => { if (!busy) setConfirm(null); }} onConfirm={signOutAll} />}
  </div>;
}
