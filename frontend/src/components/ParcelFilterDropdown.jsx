import { Check, ChevronDown } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { useFilterMenuAlignment } from '../hooks/useFilterMenuAlignment.js';
import { MobileFilterChoices, MobileFilterContext } from './MobileFilters.jsx';

export function ParcelFilterDropdown(props) {
  const inMobileDrawer = useContext(MobileFilterContext);
  if (inMobileDrawer && props.desktopOnly) return null;
  if (inMobileDrawer && props.options.length <= 8) {
    const { id, label, options, value, onChange, disabled } = props;
    return <MobileFilterChoices id={id} legend={id === 'date' ? 'Date range' : label.replace(/:$/, '')}
      options={options} value={value} onChange={onChange} disabled={disabled} />;
  }
  return <FilterDropdown {...props} />;
}

function FilterDropdown({ id, icon: Icon, label, ariaLabel = label.replace(':', ''),
  options, value, openFilter, setOpenFilter, onChange, disabled = false, className = '' }) {
  const menuId = useId();
  const root = useRef(null), trigger = useRef(null), menu = useRef(null);
  const [localFilter, setLocalFilter] = useState(null);
  const changeOpen = setOpenFilter || setLocalFilter;
  const open = !disabled && (setOpenFilter ? openFilter : localFilter) === id;
  const selected = options.find(option => option.value === value) || options[0];

  useFilterMenuAlignment(menu, open, options);

  useEffect(() => {
    if (!open) return;
    const dismiss = event => {
      if (!root.current?.contains(event.target)) changeOpen(null);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, changeOpen]);

  function handleKey(event) {
    if (disabled) return;
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      changeOpen(null);
      trigger.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const fromTrigger = event.target === trigger.current;
    if (fromTrigger && ['Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const key = event.key;
    if (fromTrigger) {
      changeOpen(id);
      requestAnimationFrame(() => {
        const choices = menu.current?.querySelectorAll('[role="option"]');
        choices?.[key === 'ArrowUp' ? choices.length - 1 : 0]?.focus();
      });
      return;
    }
    const choices = [...menu.current.querySelectorAll('[role="option"]')];
    const index = choices.indexOf(event.target);
    const next = key === 'Home' ? 0 : key === 'End' ? choices.length - 1
      : (index + (key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
    choices[next]?.focus();
  }

  return <div ref={root} className={`parcel-filter-dropdown ${className}`} data-filter={id} data-value={value} onKeyDown={handleKey}
    onBlur={event => { if (open && !event.currentTarget.contains(event.relatedTarget)) changeOpen(null); }}>
    <button ref={trigger} type="button" disabled={disabled} className={`parcel-filter-trigger${open ? ' open' : ''}`}
      aria-haspopup="listbox" aria-expanded={open} aria-label={`${ariaLabel}: ${selected.label}`}
      title={`${ariaLabel}: ${selected.label}`} aria-controls={open ? menuId : undefined}
      onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        changeOpen(open ? null : id);
      }}>
      <Icon size={15} aria-hidden="true" />
      <span className="parcel-filter-context">{label}</span>
      <strong>{selected.label}</strong>
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <div ref={menu} className="parcel-filter-menu" id={menuId} role="listbox" aria-label={ariaLabel}>
      {options.map(option => <button key={option.value} type="button" role="option" title={option.label}
        data-value={option.value} className={option.value === selected.value ? 'active' : ''} aria-selected={option.value === selected.value}
        onClick={() => { onChange(option.value); changeOpen(null); trigger.current?.focus(); }}>
        <span>{option.label}</span>
        {option.value === selected.value && <Check size={14} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}
