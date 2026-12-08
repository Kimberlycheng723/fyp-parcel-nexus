import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowUpDown, SlidersHorizontal, X } from 'lucide-react';

const mobileQuery = '(max-width: 760px)';
const isMobile = () => window.matchMedia(mobileQuery).matches;
function subscribeToMobile(callback) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

export function useMobileFilterLayout() {
  return useSyncExternalStore(subscribeToMobile, isMobile, () => false);
}

export function useMobileFilters(active) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return {
    toggle: { id, open, active: Boolean(active), onToggle: () => setOpen(value => !value) },
    panel: { id, open, onClose: () => setOpen(false) },
  };
}

export function MobileFilterToggle({ id, open, active, onToggle, standalone = false }) {
  const label = active ? 'Filters (active)' : 'Filters';
  return <button id={`${id}-trigger`} type="button" className={`mobile-filter-toggle${standalone ? ' is-standalone' : ''}`}
    aria-label={label} title={label} aria-expanded={open} aria-haspopup="dialog" aria-controls={id} data-active={active} onClick={onToggle}>
    <SlidersHorizontal size={17} aria-hidden="true" />
    {standalone && 'Filters'}
    {active && <span className="mobile-filter-dot" aria-hidden="true" />}
  </button>;
}

export function MobileSortOptions({ id, legend = 'Sort by', hideLegend = false, options, value, onChange }) {
  const name = useId();
  return <fieldset className="mobile-sort-options" data-sort-filter={id}>
    <legend className={hideLegend ? 'sr-only' : undefined}><span><ArrowUpDown size={15} aria-hidden="true" />{legend}</span></legend>
    {options.map(option => <label key={option.value}>
      <span>{option.label}</span><input type="radio" name={name} value={option.value} checked={value === option.value}
        onChange={() => onChange(option.value)} />
    </label>)}
  </fieldset>;
}

export function MobileFilterPanel({ id, open, onClose, children, desktopContent = children, heading = 'Filter', onReset, onApply, actionLabel = 'Done' }) {
  const mobile = useMobileFilterLayout();
  const dialog = useRef(null);

  useLayoutEffect(() => {
    if (!mobile || !open) return;
    const sheet = dialog.current;
    const trigger = document.getElementById(`${id}-trigger`);
    const overflow = document.body.style.overflow;
    sheet.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      sheet.close();
      document.body.style.overflow = overflow;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [id, mobile, open]);

  return mobile ? <dialog id={id} ref={dialog} className="mobile-filter-drawer" aria-labelledby={`${id}-title`}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const { top, bottom, left, right } = event.currentTarget.getBoundingClientRect();
      if (event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right) onClose();
    }}>
    <header><h2 id={`${id}-title`}>{heading}</h2><button type="button" autoFocus aria-label="Close filters" onClick={onClose}><X size={20} aria-hidden="true" /></button></header>
    <div className="mobile-filter-body">{children}</div>
    <footer>
      {onReset && <button type="button" className="secondary-button mobile-filter-reset" onClick={onReset}>Reset</button>}
      <button type="button" className="primary-button" onClick={onApply ?? onClose}>{actionLabel}</button>
    </footer>
  </dialog> : desktopContent;
}
