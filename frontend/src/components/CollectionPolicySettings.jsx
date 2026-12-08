import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiRequest } from '../services/api.js';
import '../styles/collection-policy.css';

const labels = ['First reminder', 'Second reminder', 'Third reminder'];
const editable = policy => ({ collection_days: String(policy.collection_days),
  reminder_days: policy.reminder_days.map(day => day === null ? null : String(day)) });

export function CollectionPolicySettings() {
  const [policy, setPolicy] = useState(null), [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const pending = useRef(false);
  const dirty = Boolean(policy && JSON.stringify(form) !== JSON.stringify(editable(policy)));
  async function load(signal) {
    setLoading(true); setError(''); setNotice(''); setConflict(false);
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
  function change(next) { setForm(next); setNotice(''); setError(''); }
  const enabled = form?.reminder_days.filter(day => day !== null).map(Number) || [];
  const valid = form && /^\d+$/.test(form.collection_days) && Number(form.collection_days) >= 1 && Number(form.collection_days) <= 365
    && form.reminder_days.every(day => day === null || /^\d+$/.test(day) && Number(day) <= 365)
    && enabled.every((day, index) => index === 0 || day > enabled[index - 1]);
  async function save(event) {
    event.preventDefault();
    if (!valid || !dirty || pending.current) return;
    pending.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const result = await apiRequest('/collection-policy', { method: 'PUT', body: {
        collection_days: Number(form.collection_days), reminder_days: form.reminder_days.map(day => day === null ? null : Number(day)), version: policy.version
      } });
      setPolicy(result.policy); setForm(editable(result.policy)); setNotice('Collection policy saved.');
    } catch (failure) { setError(failure.message); setConflict(failure.status === 409); }
    finally { pending.current = false; setSaving(false); }
  }
  return <section className="collection-policy-settings">
    <header><h2>Collection Policy</h2><p>Set the collection period and automatic overdue reminders.</p></header>
    {loading ? <p role="status">Loading collection policy...</p> : !form ? <div role="alert"><p className="collection-inline-error">{error}</p>
      <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Retry</button></div> : <>
      <form onSubmit={save} data-unsaved-changes={dirty} data-unsaved-busy={saving}>
        <div className="collection-policy-row"><label htmlFor="policy-collection-days">Collection period</label>
          <div className="collection-policy-value"><input id="policy-collection-days" type="number" min="1" max="365" step="1" required
            value={form.collection_days} disabled={saving} onChange={event => change({ ...form, collection_days: event.target.value })} /><span>days</span></div></div>
        <fieldset disabled={saving}><legend>Overdue reminders</legend><p>Days are counted from the collection deadline. Use 0 to send a reminder when the parcel becomes overdue.</p>
          {labels.map((label, index) => <div className="collection-policy-row" key={label}>
            <label className="collection-policy-toggle"><input type="checkbox" checked={form.reminder_days[index] !== null}
              onChange={event => change({ ...form, reminder_days: form.reminder_days.map((day, i) => i === index ? event.target.checked ? String([0, 3, 7][i]) : null : day) })} />{label}</label>
            <div className="collection-policy-value"><input aria-label={`${label} days overdue`} type="number" min="0" max="365" step="1" required
              disabled={form.reminder_days[index] === null} value={form.reminder_days[index] ?? ''}
              onChange={event => change({ ...form, reminder_days: form.reminder_days.map((day, i) => i === index ? event.target.value : day) })} /><span>days overdue</span></div>
          </div>)}
        </fieldset>
        <p className="collection-policy-scope">Changes apply to new registrations and future unit-reassignment deadline resets. Existing parcels keep their current deadlines and reminder schedules.</p>
        {!valid && <p className="collection-inline-error" role="alert">Use whole-day values from 1 to 365 for collection and 0 to 365 for reminders. Enabled reminders must be in increasing order.</p>}
        {error && <p className="collection-inline-error" role="alert">{error}</p>}
        {conflict && <button className="secondary-button" type="button" onClick={() => load()}><RefreshCw size={16} />Reload latest policy</button>}
        {notice && <p role="status">{notice}</p>}
        <footer><span>{policy.updated_by ? `Last updated: ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(policy.updated_at))} · ${policy.updated_by_name || 'Admin'}` : 'Default policy'}</span>
          <div><button className="secondary-button" type="button" disabled={!dirty || saving} onClick={() => { setForm(editable(policy)); setError(''); setNotice(''); }}>Cancel</button>
            <button className="dark-action-button" data-unsaved-save type="submit" disabled={!dirty || !valid || saving}>{saving ? 'Saving...' : 'Save changes'}</button></div></footer>
      </form>
    </>}
  </section>;
}
