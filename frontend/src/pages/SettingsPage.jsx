import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { ParcelRoomSettings } from "./ParcelRoomsPage.jsx";
import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { CollectionPolicySettings } from '../components/CollectionPolicySettings.jsx';
import { ResidentAssistantSettings } from '../components/ResidentAssistantSettings.jsx';
import { CondominiumInformationSettings } from '../components/CondominiumInformationSettings.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';

export function SettingsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('rooms');
  const content = useRef(null);
  const tabs = [['rooms', 'Parcel Rooms'], ['policy', 'Collection Policy'], ['assistant', 'AI Assistant'], ['condominium', 'Condominium Information']];
  function selectTab(key) {
    if (tab === key || blockUnsavedDismissal(content.current)) return false;
    setTab(key);
    return true;
  }
  return (
    <ProtectedLayout>
      <main className="settings-page">
        {user?.role === 'ADMIN' && <div className="system-settings-tabs" role="tablist" aria-label="System settings">
          {tabs.map(([key, label], index) => <button key={key} type="button" role="tab"
            id={`settings-tab-${key}`} tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} aria-controls="system-settings-content"
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? tabs[0][0] : event.key === 'End' ? tabs.at(-1)[0]
                : tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length][0];
              if (selectTab(next)) document.getElementById(`settings-tab-${next}`)?.focus();
            }} onClick={() => selectTab(key)}>{label}</button>)}
        </div>}
        <div ref={content} id="system-settings-content" role={user?.role === 'ADMIN' ? 'tabpanel' : undefined}
          aria-labelledby={user?.role === 'ADMIN' ? `settings-tab-${tab}` : undefined}>{user?.role === 'ADMIN' && tab === 'policy' ? <CollectionPolicySettings />
            : user?.role === 'ADMIN' && tab === 'assistant' ? <ResidentAssistantSettings />
              : user?.role === 'ADMIN' && tab === 'condominium' ? <CondominiumInformationSettings /> : <ParcelRoomSettings />}</div>
      </main>
    </ProtectedLayout>
  );
}
