import { ChevronDown, Truck } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { courierBadgeStyle, courierCode } from '../../utils/courierBadges.js';
import { AuthFieldError } from '../common/AuthFieldError.jsx';

export function IssueCourierSelect({ couriers, value, onChange, disabled, status, error = '', onRetry, customName = '', onCustomNameChange }) {
  const id = useId();
  const root = useRef(null), trigger = useRef(null), options = useRef([]);
  const customInput = useRef(null), focusAfterChoice = useRef(false);
  const search = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const unavailable = disabled || status !== 'ready' || couriers.length === 0;
  const custom = value?.courier_id === 'OTHER';

  useEffect(() => {
    if (!focusAfterChoice.current) return;
    focusAfterChoice.current = false;
    (custom ? customInput : trigger).current?.focus();
  }, [value?.courier_id]);

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); };
  }, [open]);
  useEffect(() => { if (unavailable) setOpen(false); }, [unavailable]);
  useEffect(() => {
    const option = options.current[active];
    if (!open || !option) return;
    const bounds = option.parentElement.getBoundingClientRect(), item = option.getBoundingClientRect();
    if (item.top < bounds.top) option.parentElement.scrollTop -= bounds.top - item.top;
    else if (item.bottom > bounds.bottom) option.parentElement.scrollTop += item.bottom - bounds.bottom;
  }, [open, active]);

  function expand() {
    setActive(Math.max(0, couriers.findIndex(row => row.courier_id === value?.courier_id)));
    setOpen(true);
  }
  function choose(index) {
    if (!couriers[index]) return;
    if (couriers[index].courier_id === value?.courier_id) (custom ? customInput : trigger).current?.focus();
    else focusAfterChoice.current = true;
    onChange(couriers[index]); setOpen(false);
  }
  function keyDown(event) {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    else if (event.key === 'Tab') setOpen(false);
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (!open) expand();
      if (event.key === 'Home') setActive(0);
      else if (event.key === 'End') setActive(couriers.length - 1);
      else if (open) setActive(index => (index + (event.key === 'ArrowDown' ? 1 : couriers.length - 1)) % couriers.length);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); if (open) choose(active); else expand();
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now();
      search.current = { text: (now - search.current.time < 700 ? search.current.text : '') + event.key.toLowerCase(), time: now };
      const match = couriers.findIndex(row => [row.courier_name, row.courier_code].some(text => text?.toLowerCase().startsWith(search.current.text)));
      if (!open) expand(); if (match >= 0) setActive(match);
    }
  }

  function badge(courier) {
    if (courier.courier_id === 'OTHER') return <span className="ops-recent-icon issue-parcel-courier issue-courier-other" aria-hidden="true"><Truck size={18} /></span>;
    return <span className="ops-recent-icon issue-parcel-courier" style={courierBadgeStyle(courier)} aria-hidden="true">{courierCode(courier)}</span>;
  }

  return <div className="dispute-form-field issue-courier-select" ref={root}>
    <span id={`${id}-label`}>Courier <b>*</b></span>
    {custom ? <div className={`issue-type-trigger issue-courier-trigger issue-courier-custom-control${unavailable ? ' is-disabled' : ''}`}>
      {badge(value)}
      <input ref={customInput} role="combobox" type="text" value={customName} onChange={event => onCustomNameChange(event.target.value)}
        placeholder="Enter courier name" aria-label="Courier" aria-labelledby={`${id}-label`} aria-required="true" required maxLength={120} autoComplete="off"
        aria-autocomplete="none" aria-haspopup="listbox" aria-controls={`${id}-options`} aria-expanded={open} aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined} aria-activedescendant={open ? `${id}-option-${active}` : undefined} disabled={unavailable}
        onKeyDown={event => {
          if (['ArrowDown', 'ArrowUp', 'Escape', 'Tab'].includes(event.key) || (open && ['Home','End'].includes(event.key))) keyDown(event);
          else if (event.key === 'Enter') { event.preventDefault(); if (open) choose(active); }
        }} />
      <button type="button" aria-label="Choose a different courier" title="Choose a different courier" disabled={unavailable} onClick={() => {
        customInput.current?.focus(); if (open) setOpen(false); else expand();
      }}><ChevronDown size={17} aria-hidden="true" /></button>
    </div> : <button ref={trigger} type="button" role="combobox" className="issue-type-trigger issue-courier-trigger" disabled={unavailable}
      aria-labelledby={`${id}-label`} aria-required="true" aria-haspopup="listbox" aria-controls={`${id}-options`} aria-expanded={open}
      aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-value ${id}-error` : `${id}-value`} aria-activedescendant={open ? `${id}-option-${active}` : undefined}
      onClick={() => open ? setOpen(false) : expand()} onKeyDown={keyDown}>
      {value && badge(value)}<span id={`${id}-value`} title={value?.courier_name} className={`issue-courier-name${value ? '' : ' is-placeholder'}`}>{value?.courier_name || (status === 'loading' ? <span className="sr-only" role="status">Loading couriers</span> : 'Select courier')}</span><ChevronDown size={17} aria-hidden="true" />
    </button>}
    <AuthFieldError id={`${id}-error`} message={error} />
    {status === 'error' && <small role="alert">Unable to load couriers. <button type="button" onClick={onRetry}>Retry</button></small>}
    {status === 'ready' && couriers.length === 0 && <small role="status">No couriers are available. Please contact the Guard team.</small>}
    {open && <div className="issue-type-options issue-courier-options" role="listbox" id={`${id}-options`} aria-labelledby={`${id}-label`}>
      {couriers.map((courier, index) => <div key={courier.courier_id} ref={node => { options.current[index] = node; }} id={`${id}-option-${index}`}
        role="option" aria-label={courier.courier_name} aria-selected={value?.courier_id === courier.courier_id}
        className={`issue-type-option${active === index ? ' is-active' : ''}`} onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        {badge(courier)}<span className="issue-courier-name">{courier.courier_name}</span>
      </div>)}
    </div>}
  </div>;
}
