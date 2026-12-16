import { createContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SlidersHorizontal } from 'lucide-react';

export const MobileFilterContext = createContext(false);

const mobileQuery = '(max-width: 599px), (max-height: 500px) and (hover: none) and (pointer: coarse)';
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

export function MobileFilterToggle({ id, open, active, onToggle, standalone = false, forced = false }) {
  const label = active ? 'Filters (active)' : 'Filters';
  return <button id={`${id}-trigger`} type="button" className={`mobile-filter-toggle${standalone ? ' is-standalone' : ''}${forced ? ' is-forced' : ''}`}
    aria-label={label} title={label} aria-expanded={open} aria-haspopup="dialog" aria-controls={id} data-active={active} onClick={onToggle}>
    <SlidersHorizontal size={17} aria-hidden="true" />
    {standalone && 'Filters'}
    {active && <span className="mobile-filter-dot" aria-hidden="true" />}
  </button>;
}

export function MobileFilterChoices({ id, legend, options, value, onChange, disabled, sort = false }) {
  const name = useId();
  return <fieldset className={`mobile-choice-group${sort ? ' mobile-sort-options' : ''}`} data-choice-filter={id}
    data-filter={sort ? undefined : id} data-value={value} disabled={disabled}>
    <legend>{legend}</legend>
    <div className="mobile-choice-grid">
      {options.map(option => <label key={option.value} title={option.label}>
        <input className="sr-only" type="radio" name={name} value={option.value} checked={value === option.value}
          onChange={() => onChange(option.value)} />
        <span>{option.label}</span>
      </label>)}
    </div>
  </fieldset>;
}

export function MobileSortOptions({ legend = 'Sort by', ...props }) {
  return <MobileFilterChoices {...props} legend={legend} sort />;
}

export function MobileFilterPanel({ id, open, onClose, children, desktopContent = children, heading = 'Filter', onReset, onApply, force = false }) {
  // force: pages that show phone cards on tablets also use the phone filter sheet there.
  const mobile = useMobileFilterLayout() || force;
  const dialog = useRef(null);
  const body = useRef(null);

  useLayoutEffect(() => {
    if (!mobile || !open) return;
    const sheet = dialog.current;
    const trigger = document.getElementById(`${id}-trigger`);
    const overflow = document.body.style.overflow;
    sheet.showModal();
    body.current?.focus({ preventScroll: true });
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
    <h2 id={`${id}-title`} className="sr-only">{heading}</h2>
    <MobileFilterContext.Provider value><div ref={body} className="mobile-filter-body" tabIndex={-1}>{children}</div></MobileFilterContext.Provider>
    <footer>
      {onReset && <button type="button" className="secondary-button mobile-filter-reset" onClick={onReset}>Reset</button>}
      <button type="button" className="primary-button" onClick={onApply ?? onClose}>Done</button>
    </footer>
  </dialog> : desktopContent;
}
