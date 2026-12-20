import { Check, ChevronDown, Search } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { useFilterMenuAlignment } from '../../hooks/useFilterMenuAlignment.js';
import { MobileFilterChoices, MobileFilterContext } from './MobileFilters.jsx';

export function ParcelFilterDropdown(props) {
  const inMobileDrawer = useContext(MobileFilterContext);
  if (inMobileDrawer && props.desktopOnly) return null;
  if (inMobileDrawer && !props.search && props.options.length <= 8) {
    const { id, label, options, value, onChange, disabled } = props;
    return <MobileFilterChoices id={id} legend={id === 'date' ? 'Date range' : label.replace(/:$/, '')}
      options={options} value={value} onChange={onChange} disabled={disabled} />;
  }
  return <FilterDropdown {...props} inline={inMobileDrawer && props.mobileInline} />;
}

function FilterDropdown({ id, icon: Icon, label, ariaLabel = label.replace(':', ''), describedBy,
  options, value, openFilter, setOpenFilter, onChange, disabled = false, className = '', search, renderOption, inline = false, placeholder }) {
  const menuId = useId();
  const root = useRef(null), trigger = useRef(null), menu = useRef(null), searchInput = useRef(null);
  const [localFilter, setLocalFilter] = useState(null);
  const [query, setQuery] = useState('');
  const changeOpen = setOpenFilter || setLocalFilter;
  const open = inline || (!disabled && (setOpenFilter ? openFilter : localFilter) === id);
  const selected = options.find(option => option.value === value) || (placeholder === undefined ? options[0] : undefined);
  const selectedLabel = selected?.label ?? placeholder;
  const term = query.trim().toLowerCase();
  const fixed = options.slice(0, search?.afterOptions ?? 0);
  const searchable = options.slice(fixed.length);
  const visible = search && term ? searchable.filter(option => `${option.label} ${option.searchText || ''}`.toLowerCase().includes(term)) : searchable;

  useFilterMenuAlignment(menu, open && !inline, options);

  useEffect(() => {
    if (!open || inline) return;
    const dismiss = event => {
      if (!root.current?.contains(event.target)) changeOpen(null);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, inline, changeOpen]);

  function handleKey(event) {
    if (disabled) return;
    if (inline && !menu.current?.contains(event.target)) return;
    if (open && !inline && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      changeOpen(null);
      trigger.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const fromTrigger = event.target === trigger.current;
    if (event.target === searchInput.current && ['Home', 'End'].includes(event.key)) return;
    if (fromTrigger && ['Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const key = event.key;
    if (fromTrigger) {
      if (!open) setQuery('');
      changeOpen(id);
      requestAnimationFrame(() => {
        const choices = menu.current?.querySelectorAll('[role="option"]');
        choices?.[key === 'ArrowUp' ? choices.length - 1 : 0]?.focus();
      });
      return;
    }
    const choices = [...menu.current.querySelectorAll('[role="option"]')];
    if (event.target === searchInput.current) {
      if (inline && key === 'ArrowUp') {
        (root.current.querySelector('.mobile-choice-grid input:checked') || root.current.querySelector('.mobile-choice-grid input'))?.focus();
        return;
      }
      choices[inline ? 0 : key === 'ArrowUp' ? fixed.length - 1 : fixed.length]?.focus();
      return;
    }
    const index = choices.indexOf(event.target);
    const next = key === 'Home' ? 0 : key === 'End' ? choices.length - 1
      : index < 0 ? (key === 'ArrowUp' ? choices.length - 1 : 0)
        : (index + (key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
    choices[next]?.focus();
  }

  const optionButton = option => <button key={option.value} type="button" role="option" title={option.label} disabled={disabled}
    data-value={option.value} className={option.value === selected?.value ? 'active' : ''} aria-selected={option.value === selected?.value}
    onClick={() => { if (!inline) { changeOpen(null); trigger.current?.focus(); } onChange(option.value); }}>
    {renderOption ? renderOption(option) : <span>{option.label}</span>}
    {option.value === selected?.value && <Check size={14} aria-hidden="true" />}
  </button>;
  const shortcuts = fixed.length > 0 && <div role="listbox" aria-label={`${ariaLabel} shortcuts`}>{fixed.map(optionButton)}</div>;

  return <div ref={root} className={`parcel-filter-dropdown ${className}`} data-filter={id} data-value={value} onKeyDown={handleKey}
    onBlur={event => { if (open && !inline && !event.currentTarget.contains(event.relatedTarget)) changeOpen(null); }}>
    {inline && <MobileFilterChoices legend={ariaLabel} options={fixed} value={value} onChange={onChange} disabled={disabled} />}
    {!inline && <button ref={trigger} type="button" disabled={disabled} className={`parcel-filter-trigger${open ? ' open' : ''}`}
      aria-haspopup="listbox" aria-expanded={open} aria-label={`${ariaLabel}: ${selectedLabel}`}
      title={`${ariaLabel}: ${selectedLabel}`} aria-controls={open ? menuId : undefined} aria-describedby={describedBy}
      onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        if (!open && search) setQuery('');
        changeOpen(open ? null : id);
      }}>
      {Icon && <Icon size={15} aria-hidden="true" />}
      {label && <span className="parcel-filter-context">{label}</span>}
      <strong className={selected ? undefined : 'is-placeholder'}>{selectedLabel}</strong>
      <ChevronDown size={14} aria-hidden="true" />
    </button>}
    {open && <div ref={menu} className={`parcel-filter-menu${inline ? ' is-inline' : ''}`} id={search ? undefined : menuId}
      role={search ? undefined : 'listbox'} aria-label={search ? undefined : ariaLabel}>
      {!inline && shortcuts}
      {search && <label className="filter-menu-search parcel-filter-search"><Search size={14} aria-hidden="true" />
        <input ref={searchInput} type="search" aria-label={search.label} placeholder={search.label} disabled={disabled} value={query} onChange={event => setQuery(event.target.value)} />
      </label>}
      <div id={search ? menuId : undefined} role={search ? 'listbox' : 'presentation'} aria-label={search ? ariaLabel : undefined}>
        {visible.map(optionButton)}
      </div>
      {search && (search.loading ? <p role="status">Loading staff...</p> : search.error
        ? <button type="button" onClick={search.onRetry}>Retry Loading Staff</button>
        : !visible.length && <p role="status">No matching staff</p>)}
    </div>}
  </div>;
}
