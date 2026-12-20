import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';
import { LoadingSkeleton } from '../common/Spinner.jsx';
import { useEffect, useRef, useState } from 'react';
import { Check, Info, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import '../../styles/collection-policy.css';
import { useSaveFeedback } from '../../hooks/useSaveFeedback.js';

const labels = ['First reminder', 'Second reminder', 'Third reminder'];
const defaultDays = [0, 3, 7];
const editable = policy => ({ collection_days: String(policy.collection_days),
  reminder_days: policy.reminder_days.map(day => day === null ? null : String(day)) });

export function CollectionPolicySettings() {
  const [policy, setPolicy] = useState(null), [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const saveFeedback = useSaveFeedback();
  const pending = useRef(false);
  const dirty = Boolean(policy && JSON.stringify(form) !== JSON.stringify(editable(policy)));
  async function load(signal) {
    setLoading(true); setError(''); setConflict(false); saveFeedback.clearSaved();
    try {
      const result = await apiRequest('/collection-policy', { signal });
      if (!signal?.aborted) { setPolicy(result.policy); setForm(editable(result.policy)); }
    } catch (failure) { if (!signal?.aborted) setError(failure.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, []);
  useEffect(() => {
    function warn(event) { if (dirty) { event.preventDefault(); event.returnValue = ''; } }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change(next) { setForm(next); setError(''); saveFeedback.clearSaved(); }
  const wholeDays = (day, min = 0) => /^\d+$/.test(day) && Number(day) >= min && Number(day) <= 365;
  const collectionValid = form && wholeDays(form.collection_days, 1);
  const reminderErrors = form?.reminder_days.map((day, index, days) => {
    if (day === null) return '';
    if (!wholeDays(day)) return 'Enter whole days from 0 to 365.';
    const conflicts = labels.slice(0, index).filter((_, i) => wholeDays(days[i]) && Number(day) <= Number(days[i]));
    return conflicts.length ? `Must be later than the ${conflicts.map(label => label.toLowerCase()).join(' and ')}.` : '';
  }) || [];
  const valid = collectionValid && !reminderErrors.some(Boolean);
  async function save(event) {
    event.preventDefault();
    if (!valid || !dirty || pending.current) return;
    pending.current = true; setSaving(true); setError('');
    try {
      const result = await apiRequest('/collection-policy', { method: 'PUT', body: {
        collection_days: Number(form.collection_days), reminder_days: form.reminder_days.map(day => day === null ? null : Number(day)), version: policy.version
      } });
      setPolicy(result.policy); setForm(editable(result.policy)); setConflict(false); saveFeedback.markSaved();
    } catch (failure) { setError(failure.message); setConflict(failure.status === 409); }
    finally { pending.current = false; setSaving(false); }
  }
  return <section className="collection-policy-settings">
    <header><h2>Collection Policy</h2><p>Set the collection period and automatic overdue reminders.</p></header>
    {loading ? <LoadingSkeleton label="Loading collection policy" /> : !form ? <div role="alert"><p className="collection-inline-error">{error}</p>
      <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Retry</button></div> : <>
      <div className="collection-policy-scope"><p className="system-settings-note"><Info size={16} aria-hidden="true" /><span>Changes apply to newly registered parcels and future deadline resets. Existing collection deadlines and reminder schedules remain unchanged.</span></p></div>
      <form onSubmit={save} data-unsaved-changes={dirty} data-unsaved-busy={saving}>
        <div className="system-settings-field">
          <div><label htmlFor="policy-collection-days">Collection period</label><p id="policy-collection-help">Number of days residents have to collect their parcels after registration.</p></div>
          <div className="collection-policy-value"><input id="policy-collection-days" type="number" min="1" max="365" step="1" required
            aria-describedby="policy-collection-help" value={form.collection_days} disabled={saving}
            onChange={event => change({ ...form, collection_days: event.target.value })} /><span>days after registration</span>
            {form.collection_days !== String(policy.collection_days) && <span className="collection-policy-previous">(was {policy.collection_days})</span>}</div>
        </div>
        <div className="system-settings-field">
          <div><h3 id="policy-reminder-title">Overdue reminders</h3><p id="policy-reminder-help">Schedule automatic reminders based on the number of days a parcel is overdue.</p></div>
          <fieldset className="collection-policy-reminders" aria-labelledby="policy-reminder-title" aria-describedby="policy-reminder-help" disabled={saving}>
          {labels.map((label, index) => <div className="collection-policy-row" key={label}>
            <label className="collection-policy-toggle"><input type="checkbox" checked={form.reminder_days[index] !== null}
              onChange={event => change({ ...form, reminder_days: form.reminder_days.map((day, i) => i === index ? event.target.checked ? String(defaultDays[i]) : null : day) })} />{label}:</label>
            <div className="collection-policy-value"><input aria-label={`${label} days overdue`} type="number" min="0" max="365" step="1" required
              aria-invalid={reminderErrors[index] ? true : undefined} aria-describedby={reminderErrors[index] ? `policy-reminder-error-${index}` : undefined}
              disabled={form.reminder_days[index] === null} value={form.reminder_days[index] ?? ''} placeholder={String(defaultDays[index])}
              onChange={event => change({ ...form, reminder_days: form.reminder_days.map((day, i) => i === index ? event.target.value : day) })} /><span>days overdue</span>
              {reminderErrors[index] && <p id={`policy-reminder-error-${index}`} className="collection-inline-error" role="alert">{reminderErrors[index]}</p>}</div>
          </div>)}
          </fieldset>
        </div>
        {!collectionValid && <p className="collection-inline-error" role="alert">Use whole-day values from 1 to 365 for collection.</p>}
        {error && <p className="collection-inline-error" role="alert">{error}</p>}
        {conflict && <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Reload Latest Policy</button>}
        <footer className="system-settings-form-footer">
          <span className={!policy.updated_by ? 'settings-footer-meta-empty' : undefined}>
            {policy.updated_by && `Last updated: ${formatParcelTableDateTime(policy.updated_at)} by ${policy.updated_by_name || 'Admin'}`}
            <span className="settings-save-status" role="status">{saveFeedback.saved ? 'Changes saved.' : ''}</span>
          </span>
          <div><button className="secondary-button" type="button" disabled={!dirty || saving} onClick={() => { setForm(editable(policy)); setError(''); }}>Cancel</button>
            <button className="dark-action-button" data-unsaved-save data-saved={saveFeedback.saved} type="submit" aria-busy={saving} disabled={!dirty || !valid || saving}>{saveFeedback.saved ? <><Check size={16} aria-hidden="true" />Saved</> : 'Save Changes'}</button></div></footer>
      </form>
    </>}
  </section>;
}
