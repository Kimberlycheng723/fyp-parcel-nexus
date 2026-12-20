import { ProtectedLayout } from "../components/layout/ProtectedLayout.jsx";
import { ParcelRoomSettings } from "./ParcelRoomsPage.jsx";
import { useLayoutEffect, useRef, useState } from 'react';
import { Bot, Building2, ChevronRight, Clock3, House, X } from 'lucide-react';
import { useMobileFilterLayout } from '../components/common/MobileFilters.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CollectionPolicySettings } from '../components/settings/CollectionPolicySettings.jsx';
import { ResidentAssistantSettings } from '../components/settings/ResidentAssistantSettings.jsx';
import { CondominiumInformationSettings } from '../components/settings/CondominiumInformationSettings.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';
import { replaceNavigate } from '../utils/navigation.js';

const tabs = [
  ['condominium', 'Property', Building2],
  ['rooms', 'Parcel Rooms', House],
  ['policy', 'Collection Policy', Clock3],
  ['assistant', 'AI Assistant', Bot],
];

export function SettingsPage({ initialTab = tabs[0][0] }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const mobile = useMobileFilterLayout() && isAdmin;
  const [tab, setTab] = useState(initialTab);
  const [sectionOpen, setSectionOpen] = useState(initialTab !== tabs[0][0]);
  const content = useRef(null);
  const title = useRef(null);
  const entries = useRef({});
  const moveFocus = useRef(false);
  const showSection = !mobile || sectionOpen;
  useLayoutEffect(() => {
    if (!mobile || !moveFocus.current) return;
    moveFocus.current = false;
    const target = sectionOpen ? title.current : entries.current[tab];
    window.scrollTo(0, 0);
    target?.focus({ preventScroll: true });
  }, [mobile, sectionOpen, tab]);

  function openSection(key) {
    moveFocus.current = true;
    setTab(key);
    setSectionOpen(true);
  }

  function closeSection() {
    if (blockUnsavedDismissal(content.current)) return;
    moveFocus.current = true;
    setSectionOpen(false);
  }

  function closeConfiguration() {
    if (window.history.state?.fromSystemConfigurationMenu) window.history.back();
    else replaceNavigate('/dashboard');
  }

  function selectTab(key) {
    if (tab === key || blockUnsavedDismissal(content.current)) return false;
    setTab(key);
    return true;
  }
  return (
    <ProtectedLayout pageHeading={!mobile} showTopBar={!mobile}>
      <div className="settings-page">
        {mobile && <header className="workspace-page-heading system-settings-mobile-heading">
          <h1 ref={title} tabIndex={-1}>{sectionOpen ? tabs.find(([key]) => key === tab)?.[1] : 'System Configuration'}</h1>
          <button type="button" className="issue-detail-close"
            aria-label={sectionOpen ? 'Close settings section' : 'Close System Configuration'}
            onClick={sectionOpen ? closeSection : closeConfiguration}>
            <X size={19} aria-hidden="true" />
          </button>
        </header>}
        {mobile && !sectionOpen && <nav className="system-settings-menu" aria-label="System settings">
          {tabs.map(([key, label, Icon]) => <button key={key} type="button"
            ref={node => { entries.current[key] = node; }} onClick={() => openSection(key)}>
            <Icon size={19} aria-hidden="true" /><span>{label}</span>
            <ChevronRight className="system-settings-chevron" size={18} aria-hidden="true" />
          </button>)}
        </nav>}
        {isAdmin && !mobile && <div className="system-settings-tabs" role="tablist" aria-label="System settings">
          {tabs.map(([key, label, Icon], index) => <button key={key} type="button" role="tab"
            id={`settings-tab-${key}`} tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} aria-controls="system-settings-content"
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? tabs[0][0] : event.key === 'End' ? tabs.at(-1)[0]
                : tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length][0];
              if (selectTab(next)) document.getElementById(`settings-tab-${next}`)?.focus();
            }} onClick={() => selectTab(key)}><Icon size={15} aria-hidden="true" />{label}</button>)}
        </div>}
        {showSection && <div ref={content} id="system-settings-content" className={mobile ? 'system-settings-mobile-content' : undefined}
          role={isAdmin && !mobile ? 'tabpanel' : undefined} aria-labelledby={isAdmin && !mobile ? `settings-tab-${tab}` : undefined}>
          {isAdmin && tab === 'policy' ? <CollectionPolicySettings />
            : isAdmin && tab === 'assistant' ? <ResidentAssistantSettings />
              : isAdmin && tab === 'condominium' ? <CondominiumInformationSettings /> : <ParcelRoomSettings />}
        </div>}
      </div>
    </ProtectedLayout>
  );
}
