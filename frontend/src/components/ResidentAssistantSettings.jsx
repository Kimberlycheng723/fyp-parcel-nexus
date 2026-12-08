import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiRequest } from '../services/api.js';

export function ResidentAssistantSettings() {
  const [settings, setSettings] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const pending = useRef(false);
  const dirty = Boolean(settings && enabled !== settings.enabled);
  async function load(signal) {
    setLoading(true); setError(''); setNotice(''); setConflict(false);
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
    pending.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const result = await apiRequest('/chatbot/settings', { method: 'PUT', body: { enabled, version: settings.version } });
      setSettings(result.settings); setEnabled(result.settings.enabled); setConflict(false);
      setNotice(`Resident AI Assistant ${result.settings.enabled ? 'enabled' : 'disabled'}.`);
    } catch (failure) { setError(failure.message); setConflict(failure.status === 409); }
    finally { pending.current = false; setSaving(false); }
  }
  return <section className="collection-policy-settings resident-assistant-settings">
    <header><h2>AI Assistant</h2><p>Manage AI Assistant access for residents.</p></header>
    {loading ? <p role="status">Loading AI Assistant settings...</p> : !settings ? <div role="alert">
      <p className="collection-inline-error">{error}</p>
      <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Retry</button>
    </div> : <form onSubmit={save} data-unsaved-changes={dirty} data-unsaved-busy={saving}>
      <div className="collection-policy-row">
        <label htmlFor="resident-assistant-enabled">Resident AI Assistant</label>
        <input className="assistant-settings-switch" id="resident-assistant-enabled" type="checkbox" role="switch"
          checked={enabled} disabled={saving} onChange={event => { setEnabled(event.target.checked); setNotice(''); }} />
      </div>
      <p className="collection-policy-scope">When disabled, the AI Assistant is hidden from all resident pages, including parcel collection verification, and new chat requests are blocked.</p>
      {error && <p className="collection-inline-error" role="alert">{error}</p>}
      {conflict && <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Reload latest settings</button>}
      {notice && <p role="status">{notice}</p>}
      <footer><span>{settings.updated_by ? `Last updated: ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(settings.updated_at))} · ${settings.updated_by_name || 'Admin'}` : 'Enabled by default'}</span>
        <div><button className="secondary-button" type="button" disabled={!dirty || saving}
          onClick={() => { setEnabled(settings.enabled); setError(''); setConflict(false); setNotice(''); }}>Cancel</button>
          <button className="dark-action-button" data-unsaved-save type="submit" disabled={!dirty || saving}>{saving ? 'Saving...' : 'Save changes'}</button></div></footer>
    </form>}
  </section>;
}
