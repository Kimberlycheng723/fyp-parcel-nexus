import { ChevronDown, Search } from 'lucide-react';
import { residentAvatarInitial } from '../../../../backend/shared/residentAvatar.mjs';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiRequest } from '../../services/api.js';
import { getAccessToken } from '../../services/tokenStorage.js';
import { useProfilePhoto } from '../../hooks/useProfilePhoto.js';

function personName(person) {
  return [person.first_name, person.last_name].filter(Boolean).join(' ') || person.email;
}

function selectedLabel(person) {
  return `${person.unit.full_unit_code} - ${person.email}`;
}

function RecipientAvatar({ person, token }) {
  const name = personName(person);
  const version = person.profile_photo_updated_at;
  const url = useProfilePhoto(version ? `/issues/report-recipients/${encodeURIComponent(person.user_id)}/photo` : null, version, token);
  const [failed, setFailed] = useState('');
  return <span className="workspace-profile-avatar issue-person-avatar" aria-hidden="true" title={name}>
    {url && url !== failed ? <img src={url} alt="" loading="lazy" onError={() => setFailed(url)} />
      : residentAvatarInitial(person.email)}
  </span>;
}

export function IssueReportPersonSelect({ value, onChange, disabled }) {
  const { token } = useAuth();
  const id = useId();
  const root = useRef(null);
  const input = useRef(null);
  const options = useRef([]);
  const [residents, setResidents] = useState([]);
  const [query, setQuery] = useState(value ? selectedLabel(value) : '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rows = useMemo(() => {
    const needle = value ? '' : query.trim().toLowerCase();
    return residents.filter(person => [person.email, person.unit?.full_unit_code]
      .some(text => String(text || '').toLowerCase().includes(needle)));
  }, [residents, query, value]);
  useEffect(() => { if (value) setQuery(selectedLabel(value)); }, [value]);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setLoading(true); setError(''); setResidents([]);
    async function load() {
      try {
        const found = new Map();
        let page = 1, pages = 1;
        do {
          const result = await apiRequest(`/issues/report-recipients?${new URLSearchParams({ page: String(page), limit: '100' })}`, { accessToken: token, signal: controller.signal });
          if (!current || getAccessToken() !== token) return;
          result.residents.filter(person => person.role === 'RESIDENT' && person.status === 'ACTIVE' && person.unit?.unit_id)
            .forEach(person => found.set(person.user_id, person));
          pages = Number(result.pagination.total_pages) || 0; page++;
        } while (page <= pages);
        setResidents([...found.values()]);
      } catch (requestError) {
        if (current && getAccessToken() === token) setError(requestError.message || 'Unable to load residents.');
      } finally { if (current) setLoading(false); }
    }
    void load();
    return () => { current = false; controller.abort(); };
  }, [token, retry]);

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); };
  }, [open]);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    if (open) options.current[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function search(text) {
    setQuery(text); onChange(null); setActive(0); setOpen(true);
  }
  function choose(person) {
    onChange(person);
    setQuery(selectedLabel(person));
    input.current?.focus(); setOpen(false); setActive(0);
  }
  function keyDown(event) {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    else if (event.key === 'Tab') setOpen(false);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setOpen(true);
      if (rows.length) setActive(index => open ? (index + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length : 0);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault(); if (rows[active]) choose(rows[active]);
    }
  }

  return <div className="dispute-form-field issue-parcel-search issue-report-person-search" ref={root}>
    <label id={`${id}-label`} htmlFor={id}>Who is this issue for? <b>*</b></label>
    <div className="issue-parcel-search-input">
      <Search size={17} aria-hidden="true" />
      <input id={id} ref={input} role="combobox" aria-labelledby={`${id}-label`} aria-autocomplete="list"
        aria-controls={`${id}-list`} aria-expanded={open} aria-required="true" autoComplete="off"
        aria-activedescendant={open && rows[active] ? `${id}-option-${active}` : undefined}
        placeholder="Search by unit number or email address" maxLength={254} value={query} disabled={disabled}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => search(event.target.value)} onKeyDown={keyDown} />
      <button type="button" disabled={disabled} aria-label={open ? 'Hide people' : 'Show people'} onClick={() => {
        input.current?.focus();
        setOpen(!open);
      }}><ChevronDown size={16} /></button>
    </div>
    {open && <div className="issue-parcel-popover">
      <div id={`${id}-list`} className="issue-parcel-results" role="listbox" aria-labelledby={`${id}-label`} aria-busy={loading}>
        {rows.map((person, index) => <div key={person.user_id} ref={node => { options.current[index] = node; }}
          id={`${id}-option-${index}`} role="option" aria-selected={value?.user_id === person.user_id}
          className={`issue-type-option${active === index ? ' is-active' : ''}`}
          onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(person)}>
          <RecipientAvatar person={person} token={token} />
          <span className="issue-type-copy"><span className="issue-type-title">{person.unit.full_unit_code}</span>
            <span className="issue-person-meta">{person.email}</span>
          </span>
        </div>)}
      </div>
      {loading && <p className="sr-only issue-parcel-search-state" role="status">Loading residents...</p>}
      {error && <div className="issue-parcel-search-state" role="alert">{error} <button type="button" onClick={() => setRetry(count => count + 1)}>Retry</button></div>}
      {!loading && !error && rows.length === 0 && <p className="issue-parcel-search-state" role="status">No matching resident found.</p>}
    </div>}
  </div>;
}
