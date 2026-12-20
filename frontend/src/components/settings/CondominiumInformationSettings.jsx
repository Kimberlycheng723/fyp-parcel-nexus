import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { LoadingSkeleton } from '../common/Spinner.jsx';
import { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { useCondominiumInformation } from '../../context/CondominiumInformationContext.jsx';
import { SettingsConfirmDialog } from './SettingsConfirmDialog.jsx';
import { useSaveFeedback } from '../../hooks/useSaveFeedback.js';

const editable = information => ({ name: information.name, management_email: information.management_email });
const fields = [
  ['name', 'Property name', 'text', 100, 'Displayed in the system header, emails and reports.'],
  ['management_email', 'Management email', 'email', 254, 'Displayed to signed-in users in Help & Contact, the Terms of Use and the Privacy Notice.'],
];

export function CondominiumInformationSettings() {
  const { updateInformation } = useCondominiumInformation();
  const [information, setInformation] = useState(null), [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(''), [fieldErrors, setFieldErrors] = useState({});
  const [conflict, setConflict] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const saveFeedback = useSaveFeedback();
  const pending = useRef(false);
  const dirty = Boolean(information && JSON.stringify(form) !== JSON.stringify(editable(information)));
  async function load(signal) {
    setLoading(true); setError(''); setConflict(false); setFieldErrors({}); saveFeedback.clearSaved();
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
    saveFeedback.clearSaved();
    setForm(current => ({ ...current, [field]: value }));
    setFieldErrors(current => ({ ...current, [field]: undefined }));
  }
  function save(event) {
    event.preventDefault();
    if (!dirty || pending.current || confirmation) return;
    const errors = {};
    if (!form.name.trim() || form.name.trim().length > 100 || /[\x00-\x1f\x7f]/.test(form.name)) errors.name = 'Enter a property name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.management_email.trim()) || form.management_email.trim().length > 254) errors.management_email = 'Enter a valid management email address.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) { document.getElementById(`condominium-${Object.keys(errors)[0]}`)?.focus(); return; }
    const payload = { ...form, management_email: form.management_email.trim().toLowerCase(), version: information.version };
    if (payload.management_email !== information.management_email.trim().toLowerCase()) setConfirmation(payload);
    else void persist(payload);
  }
  async function persist(payload) {
    if (pending.current) return;
    setConfirmation(null);
    pending.current = true; setSaving(true); setError('');
    try {
      const result = await apiRequest('/condominium-information', { method: 'PUT', body: payload });
      setInformation(result.information); setForm(editable(result.information)); updateInformation(result.information);
      setConflict(false);
      saveFeedback.markSaved();
    } catch (failure) { setError(failure.message); setFieldErrors(failure.fieldErrors || {}); setConflict(failure.status === 409); }
    finally { pending.current = false; setSaving(false); }
  }
  return <section className="collection-policy-settings condominium-information-settings">
    <header><h2>Property</h2><p>Manage your property&rsquo;s name and contact information.</p></header>
    {loading ? <LoadingSkeleton label="Loading property information" /> : !form ? <div role="alert">
      <p className="collection-inline-error">{error}</p><button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Retry</button>
    </div> : <form noValidate onSubmit={save} data-unsaved-changes={dirty} data-unsaved-busy={saving}>
      {fields.map(([field, label, type, max, help]) => {
        const id = `condominium-${field}`;
        const isEmail = field === 'management_email';
        return <div className="condominium-information-field" key={field}>
          <div><label htmlFor={id}>{label}</label><p id={`${id}-help`}>{help}</p></div>
          <div><input id={id} type={type} value={form[field]} maxLength={max} required disabled={saving}
            autoComplete={isEmail ? 'off' : 'organization'} aria-invalid={Boolean(fieldErrors[field])}
            aria-describedby={[`${id}-help`, fieldErrors[field] && `${id}-error`].filter(Boolean).join(' ')} onChange={event => change(field, event.target.value)} />
            {fieldErrors[field] && <p id={`${id}-error`} className="collection-inline-error" role="alert">{fieldErrors[field]}</p>}
          </div>
        </div>;
      })}
      {error && <p className="collection-inline-error" role="alert">{error}</p>}
      {conflict && <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Reload Latest Information</button>}
      <footer className="system-settings-form-footer"><span>{information.updated_by ? `Last updated: ${formatParcelTableDateTime(information.updated_at)} by ${information.updated_by_name || 'Admin'}` : 'Default information'}<span className="settings-save-status" role="status">{saveFeedback.saved ? 'Changes saved.' : ''}</span></span>
        <div className="property-settings-actions"><button className="secondary-button" type="button" disabled={!dirty || saving} onClick={() => {
          setForm(editable(information)); setError(''); setFieldErrors({}); setConflict(false);
        }}>Cancel</button><button className="dark-action-button" data-unsaved-save data-saved={saveFeedback.saved} type="submit" aria-busy={saving} disabled={!dirty || saving}>{saveFeedback.saved ? <><Check size={16} aria-hidden="true" />Saved</> : 'Save Changes'}</button></div>
      </footer>
    </form>}
    {confirmation && <SettingsConfirmDialog title="Confirm management email" confirmLabel="Save Changes"
      onCancel={() => setConfirmation(null)} onConfirm={() => persist(confirmation)}>
      Residents will see <strong>{confirmation.management_email}</strong>. Is this correct?
    </SettingsConfirmDialog>}
  </section>;
}
