import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getCountries, getCountryCallingCode } from 'react-phone-number-input';
import labels from 'react-phone-number-input/locale/en';
import { splitProfilePhone } from '../../utils/profilePhone.js';
import { AuthFieldError } from './AuthFieldError.jsx';

const countries = getCountries().sort((a, b) => labels[a].localeCompare(labels[b]));

export function ProfilePhoneField({ country, number, onChange, readOnly, inputId, showLabel = true, error = '', errorId, placeholder }) {
  const id = useId(), root = useRef(null), trigger = useRef(null), searchInput = useRef(null);
  const numberId = inputId || `${id}-number`;
  const errorMessageId = errorId || `${numberId}-error`;
  const [open, setOpen] = useState(false), [search, setSearch] = useState(''), [active, setActive] = useState(0);
  const options = useMemo(() => countries.filter(code => `${labels[code]} +${getCountryCallingCode(code)}`.toLowerCase().includes(search.toLowerCase())), [search]);
  useEffect(() => {
    if (!open) return;
    searchInput.current?.focus();
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => { if (readOnly) setOpen(false); }, [readOnly]);
  function choose(code) { onChange(code, number); setOpen(false); trigger.current?.focus(); }
  return <div className="profile-field profile-phone-field" ref={root}>
    {showLabel && <label htmlFor={numberId}>Phone Number</label>}
    <div className={`profile-phone-shell${readOnly ? ' is-readonly' : ''}${error ? ' is-invalid' : ''}`}>
      <button ref={trigger} className="profile-phone-code" type="button" aria-label="Country calling code" title={labels[country]} aria-haspopup="dialog" aria-expanded={open} disabled={readOnly}
        onClick={() => { setSearch(''); setActive(0); setOpen(value => !value); }}>
        <span>+{getCountryCallingCode(country)}</span><ChevronDown size={13} aria-hidden="true" />
      </button>
      <input id={numberId} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={25} value={number} readOnly={readOnly} placeholder={placeholder}
        aria-invalid={Boolean(error)} aria-describedby={error ? errorMessageId : undefined}
        onChange={event => { const value = event.target.value; if (value.trim().startsWith('+')) { const next = splitProfilePhone(value); onChange(next.country, next.national); } else onChange(country, value); }} />
    </div>
    <AuthFieldError id={errorMessageId} message={error} />
    {open && <div className="profile-country-menu" role="dialog" aria-label="Choose phone country" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    }}><div className="profile-country-search"><Search size={15} aria-hidden="true" /><input ref={searchInput} type="search" aria-label="Search countries" placeholder="Search country or code" value={search}
      aria-controls={`${id}-countries`} aria-activedescendant={options[active] ? `${id}-${options[active]}` : undefined}
      onChange={event => { setSearch(event.target.value); setActive(0); }} onKeyDown={event => {
        if (['ArrowDown', 'ArrowUp'].includes(event.key) && options.length) {
          event.preventDefault(); const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length; setActive(next);
          root.current?.querySelector(`[id="${CSS.escape(`${id}-${options[next]}`)}"]`)?.scrollIntoView({ block: 'nearest' });
        }
        if (event.key === 'Enter') { event.preventDefault(); if (options[active]) choose(options[active]); }
      }} /></div>
      <ul id={`${id}-countries`} role="listbox" aria-label="Phone countries">{options.map((code, index) => <li key={code} id={`${id}-${code}`} role="option" aria-selected={country === code} className={index === active ? 'is-active' : ''}>
        <button type="button" tabIndex={-1} onClick={() => choose(code)} onMouseEnter={() => setActive(index)}><span>{labels[code]}</span><span>+{getCountryCallingCode(code)}</span></button>
      </li>)}</ul>{!options.length && <p>No matching countries.</p>}
    </div>}
  </div>;
}
