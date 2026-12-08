import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { useCondominiumInformation } from '../context/CondominiumInformationContext.jsx';

const editable = information => ({ name: information.name, management_email: information.management_email });

export function CondominiumInformationSettings() {
  const { updateInformation } = useCondominiumInformation();
  const [information, setInformation] = useState(null), [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(''), [fieldErrors, setFieldErrors] = useState({});
  const [notice, setNotice] = useState(''), [conflict, setConflict] = useState(false);
  const pending = useRef(false);
  const dirty = Boolean(information && JSON.stringify(form) !== JSON.stringify(editable(information)));
  async function load(signal) {
    setLoading(true); setError(''); setNotice(''); setConflict(false); setFieldErrors({});
    try {
      const result = await apiRequest('/condominium-information/settings', { signal });
      if (!signal?.aborted) { setInformation(result.information); setForm(editable(result.information)); updateInformation(result.information); }
    } catch (failure) { if (!signal?.aborted) setError(failure.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, []);
  useEffect(() => {
    function warn(event) { if (dirty) { event.preventDefault(); event.returnValue = ''; } }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change(field, value) {
    setForm(current => ({ ...current, [field]: value })); setNotice('');
    setFieldErrors(current => ({ ...current, [field]: undefined }));
  }
  async function save(event) {
    event.preventDefault();
    if (!dirty || pending.current) return;
    const errors = {};
    if (!form.name.trim() || form.name.trim().length > 100 || /[\x00-\x1f\x7f]/.test(form.name)) errors.name = 'Enter a condominium name from 1 to 100 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.management_email.trim()) || form.management_email.trim().length > 254) errors.management_email = 'Enter a valid management email address.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) { document.getElementById(`condominium-${Object.keys(errors)[0]}`)?.focus(); return; }
    pending.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const result = await apiRequest('/condominium-information', { method: 'PUT', body: { ...form, version: information.version } });
      setInformation(result.information); setForm(editable(result.information)); updateInformation(result.information);
      setConflict(false); setNotice('Condominium information saved.');
    } catch (failure) { setError(failure.message); setFieldErrors(failure.fieldErrors || {}); setConflict(failure.status === 409); }
    finally { pending.current = false; setSaving(false); }
  }
  return <section className="collection-policy-settings condominium-information-settings">
    <header><h2>Condominium Information</h2><p>Condominium name and public management contact.</p></header>
    {loading ? <p role="status">Loading condominium information...</p> : !form ? <div role="alert">
      <p className="collection-inline-error">{error}</p><button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Retry</button>
    </div> : <form noValidate onSubmit={save} data-unsaved-changes={dirty} data-unsaved-busy={saving}>
      {[['name', 'Condominium name', 'text', 100], ['management_email', 'Management email', 'email', 254]].map(([field, label, type, max]) => <div className="condominium-information-field" key={field}>
        <label htmlFor={`condominium-${field}`}>{label}</label>
        <div><input id={`condominium-${field}`} type={type} value={form[field]} maxLength={max} required disabled={saving}
          autoComplete={field === 'name' ? 'organization' : 'off'} aria-invalid={Boolean(fieldErrors[field])}
          aria-describedby={fieldErrors[field] ? `condominium-${field}-error` : undefined} onChange={event => change(field, event.target.value)} />
          {fieldErrors[field] && <p id={`condominium-${field}-error`} className="collection-inline-error" role="alert">{fieldErrors[field]}</p>}</div>
      </div>)}
      <p className="collection-policy-scope">The management email is shown publicly in the login page's Need help? dialog. It does not change any account's login email.</p>
      {error && <p className="collection-inline-error" role="alert">{error}</p>}
      {conflict && <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Reload latest information</button>}
      {notice && <p role="status">{notice}</p>}
      <footer><span>{information.updated_by ? `Last updated: ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(information.updated_at))} · ${information.updated_by_name || 'Admin'}` : 'Default information'}</span>
        <div><button className="secondary-button" type="button" disabled={!dirty || saving} onClick={() => {
          setForm(editable(information)); setError(''); setFieldErrors({}); setConflict(false); setNotice('');
        }}>Cancel</button><button className="dark-action-button" data-unsaved-save type="submit" disabled={!dirty || saving}>{saving ? 'Saving...' : 'Save changes'}</button></div>
      </footer>
    </form>}
  </section>;
}
