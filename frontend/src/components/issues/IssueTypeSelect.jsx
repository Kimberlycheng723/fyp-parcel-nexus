import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { DISPUTE_ISSUE_TYPES } from '../../utils/disputes.js';
import { AuthFieldError } from '../common/AuthFieldError.jsx';
import missingParcel from '../../assets/issues/missing-parcel-v2.png';
import incorrectCollection from '../../assets/issues/unrecognized-collection-v2.png';
import incorrectDetails from '../../assets/issues/wrong-parcel-door-v3.png';
import notInSystem from '../../assets/issues/not-in-system-v2.png';
import other from '../../assets/issues/other-v2.png';

const illustrations = {
  MISSING_PARCEL: missingParcel,
  INCORRECT_COLLECTION_STATUS: incorrectCollection,
  INCORRECT_PARCEL_DETAILS: incorrectDetails,
  PARCEL_NOT_IN_SYSTEM: notInSystem,
  OTHER: other
};

function IssueIllustration({ type }) {
  return <span className="issue-type-art" aria-hidden="true"><img className="issue-type-illustration" src={illustrations[type]} alt="" aria-hidden="true" width="56" height="56" /></span>;
}

export function IssueTypeSelect({ value, onChange, disabled = false, readOnly = false, error = '', label = 'Issue category', placeholder = 'Choose an issue category', categories = DISPUTE_ISSUE_TYPES }) {
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const options = useRef([]);
  const search = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = DISPUTE_ISSUE_TYPES.find(item => item.value === value);

  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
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
    const itemBounds = option.getBoundingClientRect();
    const listBounds = list.getBoundingClientRect();
    // Scroll only the options, keeping the form and mobile header in place.
    if (itemBounds.top < listBounds.top) list.scrollTop -= listBounds.top - itemBounds.top;
    else if (itemBounds.bottom > listBounds.bottom) list.scrollTop += itemBounds.bottom - listBounds.bottom;
  }, [open, active]);

  function expand() {
    setActive(Math.max(0, categories.findIndex(item => item.value === value)));
    setOpen(true);
  }

  function choose(index) {
    onChange(categories[index].value);
    setOpen(false);
    trigger.current?.focus();
  }

  function keyDown(event) {
    const last = categories.length - 1;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (!open) expand();
      if (event.key === 'Home') setActive(0);
      else if (event.key === 'End') setActive(last);
      else if (open) setActive(index => (index + (event.key === 'ArrowDown' ? 1 : last)) % (last + 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(active);
      else expand();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now();
      search.current = { text: (now - search.current.time < 700 ? search.current.text : '') + event.key.toLowerCase(), time: now };
      const match = categories.findIndex(item => item.label.toLowerCase().startsWith(search.current.text));
      if (!open) expand();
      if (match >= 0) setActive(match);
    }
  }

  const categoryCopy = <>
    {selected && <IssueIllustration type={selected.value} />}
    <span className="issue-type-copy">
      <span className={`issue-type-title${selected ? '' : ' is-placeholder'}`}>{selected?.label || placeholder}</span>
      {selected && <span className="issue-type-description" id={`${id}-description`}>{selected.description}</span>}
    </span>
  </>;

  return <div className="dispute-form-field issue-type-select" ref={root}>
    <span id={`${id}-label`}>{label} <b>*</b></span>
    {readOnly ? <div className="issue-type-trigger issue-category-readonly" role="group" aria-labelledby={`${id}-label`}>{categoryCopy}</div> :
    <button ref={trigger} type="button" role="combobox" className="issue-type-trigger"
      aria-labelledby={`${id}-label`} aria-describedby={error ? `${id}-error` : selected ? `${id}-description` : undefined} aria-invalid={Boolean(error)}
      aria-required="true" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-options`}
      aria-activedescendant={open ? `${id}-option-${active}` : undefined} disabled={disabled}
      onClick={() => open ? setOpen(false) : expand()} onKeyDown={keyDown}>
      {categoryCopy}
      <ChevronDown size={18} aria-hidden="true" />
    </button>}
    <AuthFieldError id={`${id}-error`} message={error} />
    {!readOnly && open && <div id={`${id}-options`} className="issue-type-options" role="listbox" aria-labelledby={`${id}-label`}>
      {categories.map((item, index) => <div key={item.value} id={`${id}-option-${index}`}
        ref={node => { options.current[index] = node; }} role="option" aria-selected={value === item.value}
        aria-labelledby={`${id}-title-${index}`} aria-describedby={`${id}-description-${index}`}
        className={`issue-type-option${active === index ? ' is-active' : ''}`} onPointerMove={() => setActive(index)}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <IssueIllustration type={item.value} />
        <span className="issue-type-copy">
          <span className="issue-type-title" id={`${id}-title-${index}`}>{item.label}</span>
          <span className="issue-type-description" id={`${id}-description-${index}`}>{item.description}</span>
        </span>
      </div>)}
    </div>}
  </div>;
}
