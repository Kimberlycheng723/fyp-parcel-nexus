import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { LoadingSkeleton } from '../common/Spinner.jsx';
import { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useSaveFeedback } from '../../hooks/useSaveFeedback.js';

export function ResidentAssistantSettings() {
  const [settings, setSettings] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const saveFeedback = useSaveFeedback();
  const pending = useRef(false);
  const dirty = Boolean(settings && enabled !== settings.enabled);
  async function load(signal) {
    setLoading(true); setError(''); setConflict(false); saveFeedback.clearSaved();
    try {
      const result = await apiRequest('/chatbot/settings', { signal });
      if (!signal?.aborted) { setSettings(result.settings); setEnabled(result.settings.enabled); }
    } catch (failure) { if (!signal?.aborted) setError(failure.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, []);
  useEffect(() => {
    function warn(event) { if (dirty) { event.preventDefault(); event.returnValue = ''; } }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  async function save(event) {
    event.preventDefault();
    if (!dirty || pending.current) return;
    pending.current = true; setSaving(true); setError('');
    try {
      const result = await apiRequest('/chatbot/settings', { method: 'PUT', body: { enabled, version: settings.version } });
      setSettings(result.settings); setEnabled(result.settings.enabled); setConflict(false); saveFeedback.markSaved();
    } catch (failure) { setError(failure.message); setConflict(failure.status === 409); }
    finally { pending.current = false; setSaving(false); }
  }
  return <section className="collection-policy-settings resident-assistant-settings">
    <header><h2>AI Assistant</h2><p>Manage resident access to the AI Assistant.</p></header>
    {loading ? <LoadingSkeleton label="Loading AI Assistant settings" /> : !settings ? <div role="alert">
      <p className="collection-inline-error">{error}</p>
      <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Retry</button>
    </div> : <form onSubmit={save} data-unsaved-changes={dirty} data-unsaved-busy={saving}>
      <div className="system-settings-field">
        <div><label htmlFor="resident-assistant-enabled">Resident access to the AI Assistant</label><p id="resident-assistant-help">Allow residents to access the AI Assistant.</p></div>
        <div className="assistant-settings-control">
          <div className="assistant-settings-toggle"><input className="assistant-settings-switch" id="resident-assistant-enabled" type="checkbox" role="switch"
            aria-describedby="resident-assistant-help" checked={enabled} disabled={saving} onChange={event => { setEnabled(event.target.checked); saveFeedback.clearSaved(); }} />
            <span aria-hidden="true">{enabled ? 'Enabled' : 'Disabled'}</span></div>
        </div>
      </div>
      {error && <p className="collection-inline-error" role="alert">{error}</p>}
      {conflict && <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Reload Latest Settings</button>}
      <footer className="system-settings-form-footer">
        <span className={!settings.updated_by ? 'settings-footer-meta-empty' : undefined}>
          {settings.updated_by && `Last updated: ${formatParcelTableDateTime(settings.updated_at)} by ${settings.updated_by_name || 'Admin'}`}
          <span className="settings-save-status" role="status">{saveFeedback.saved ? 'Changes saved.' : ''}</span>
        </span>
        <div><button className="secondary-button" type="button" disabled={!dirty || saving}
          onClick={() => { setEnabled(settings.enabled); setError(''); setConflict(false); }}>Cancel</button>
          <button className="dark-action-button" data-unsaved-save data-saved={saveFeedback.saved} type="submit" aria-busy={saving} disabled={!dirty || saving}>{saveFeedback.saved ? <><Check size={16} aria-hidden="true" />Saved</> : 'Save Changes'}</button></div></footer>
    </form>}
  </section>;
}
