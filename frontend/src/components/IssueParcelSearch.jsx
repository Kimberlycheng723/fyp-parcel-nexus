import { ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getEligibleDisputeParcels } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getAccessToken } from '../services/tokenStorage.js';
import { courierBadgeStyle, courierCode } from '../utils/courierBadges.js';
import { formatMalaysiaDate } from '../utils/disputes.js';
import { AuthFieldError } from './AuthFieldError.jsx';

export function IssueParcelSearch({ value, onChange, disabled, onNotFound, searchText = '', onSearchChange, error: fieldError = '', residentUserId }) {
  const id = useId();
  const { user, token } = useAuth();
  const root = useRef(null);
  const input = useRef(null);
  const options = useRef([]);
  const [query, setQuery] = useState(value?.tracking_number || searchText);
  const [parcels, setParcels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rows = useMemo(() => {
    const needle = value?.tracking_number === query ? '' : query.trim().toLowerCase();
    return parcels.filter(parcel => !needle || [parcel.tracking_number, parcel.courier_name, parcel.courier_code]
      .some(text => String(text || '').toLowerCase().includes(needle)));
  }, [parcels, query, value?.tracking_number]);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setParcels([]);
    async function load() {
      try {
        const found = new Map();
        let page = 1, totalPages = 1;
        do {
          const result = await getEligibleDisputeParcels({ page, limit: 100, residentUserId }, { accessToken: token, signal: controller.signal });
          if (!current || getAccessToken() !== token) return;
          result.parcels.forEach(parcel => found.set(parcel.parcel_id, parcel));
          totalPages = Number(result.pagination.total_pages) || 0;
          page++;
        } while (page <= totalPages);
        setParcels([...found.values()]);
      } catch (requestError) {
        if (current && getAccessToken() === token) setError(requestError.message || 'Unable to load your parcels.');
      } finally {
        if (current) setLoading(false);
      }
    }
    void load();
    return () => { current = false; controller.abort(); };
  }, [user.user_id, residentUserId, token, retry]);

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    const option = options.current[active];
    if (!open || !option) return;
    const list = option.parentElement;
    const item = option.getBoundingClientRect(), bounds = list.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop -= bounds.top - item.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [active, open]);

  function search(text) {
    setQuery(text);
    onSearchChange?.(text);
    setActive(0);
    setOpen(true);
    onChange(null);
  }
  function choose(parcel) {
    setQuery(parcel.tracking_number);
    onSearchChange?.(parcel.tracking_number);
    setActive(0);
    onChange(parcel);
    input.current?.focus();
    setOpen(false);
  }
  function keyDown(event) {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    else if (event.key === 'Tab') setOpen(false);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (rows.length) setActive(index => open ? (index + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length : 0);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (rows[active]) choose(rows[active]);
    }
  }

  return <div className="dispute-form-field issue-parcel-search" ref={root}>
    <label id={`${id}-label`} htmlFor={id}>Parcel <b>*</b></label>
    <div className="issue-parcel-search-input">
      <Search size={17} aria-hidden="true" />
      <input id={id} ref={input} role="combobox" aria-labelledby={`${id}-label`} aria-autocomplete="list"
        aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? `${id}-error` : undefined}
        aria-controls={`${id}-list`} aria-expanded={open} aria-required="true" autoComplete="off"
        aria-activedescendant={open && rows[active] ? `${id}-option-${active}` : undefined}
        placeholder="Search by tracking number or courier" value={query} maxLength={120} disabled={disabled}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => search(event.target.value)} onKeyDown={keyDown} />
      {query ? <button type="button" disabled={disabled} aria-label="Clear selected parcel" onClick={() => { search(''); input.current?.focus(); }}><X size={16} /></button>
        : <button type="button" disabled={disabled} aria-label={residentUserId ? 'Show resident parcels' : 'Show my parcels'} title={residentUserId ? 'Show resident parcels' : 'Show my parcels'} onClick={() => { input.current?.focus(); setOpen(!open); }}><ChevronDown size={16} /></button>}
    </div>
    <AuthFieldError id={`${id}-error`} message={fieldError} />
    {open && <div className="issue-parcel-popover">
      <div id={`${id}-list`} className="issue-parcel-results" role="listbox" aria-labelledby={`${id}-label`} aria-busy={loading}>
        {rows.map((parcel, index) => <div key={parcel.parcel_id} ref={node => { options.current[index] = node; }}
          id={`${id}-option-${index}`} role="option" aria-selected={value?.parcel_id === parcel.parcel_id}
          aria-label={parcel.tracking_number} aria-describedby={`${id}-details-${index}`} className={`issue-type-option${active === index ? ' is-active' : ''}`}
          onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(parcel)}>
          <span className="ops-recent-icon issue-parcel-courier" style={courierBadgeStyle(parcel)} aria-hidden="true">{courierCode(parcel)}</span>
          <span className="issue-type-copy"><span className="issue-type-title">{parcel.tracking_number}</span>
            <span id={`${id}-details-${index}`} className="issue-parcel-option-details">
              <span className="issue-parcel-option-meta">Registered {formatMalaysiaDate(parcel.created_at, { year: 'numeric', month: 'short', day: 'numeric' })} · {parcel.status === 'COLLECTED' ? 'Collected' : 'Awaiting collection'}</span>
            </span>
          </span>
        </div>)}
      </div>
      {loading && <p className="issue-parcel-search-state" role="status">{residentUserId ? 'Loading resident parcels...' : 'Loading your parcels...'}</p>}
      {error && <div className="issue-parcel-search-state" role="alert">{error} <button type="button" onClick={() => setRetry(count => count + 1)}>Retry</button></div>}
      {!loading && !error && rows.length === 0 && <p className="issue-parcel-search-state" role="status">{residentUserId ? "No matching parcels found for the resident's unit." : 'No matching parcels found for your unit.'}</p>}
      <button className="issue-parcel-more" type="button" disabled={disabled} onClick={() => onNotFound(query)}>{residentUserId ? "Can't find the resident's parcel?" : "Can't find your parcel?"}</button>
    </div>}
  </div>;
}
