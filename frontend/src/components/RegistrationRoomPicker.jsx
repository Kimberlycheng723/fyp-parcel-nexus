import { Check, ChevronDown, MapPin, Search } from 'lucide-react';
import { forwardRef, useEffect, useId, useRef, useState } from 'react';

export const RegistrationRoomPicker = forwardRef(function RegistrationRoomPicker({ rooms, value, onChange, disabled, error, describedBy }, controlRef) {
  const id = useId();
  const root = useRef(null), options = useRef([]);
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [active, setActive] = useState(0);
  const selected = rooms.find(room => room.id === value);
  const filtered = rooms.filter(room => room.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const unavailable = disabled || rooms.length === 0;
  const useCards = rooms.length > 0 && rooms.length <= 5;

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) { setOpen(false); setQuery(''); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); };
  }, [open]);
  useEffect(() => { if (unavailable || useCards) { setOpen(false); setQuery(''); } }, [unavailable, useCards]);
  useEffect(() => { if (open) options.current[active]?.scrollIntoView({ block: 'nearest' }); }, [open, active]);

  function expand() { setQuery(''); setActive(Math.max(0, rooms.findIndex(room => room.id === value))); setOpen(true); }
  function choose(room) { if (!room) return; onChange(room.id); setOpen(false); setQuery(''); }
  function keyDown(event) {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); setQuery(''); }
    else if (event.key === 'Tab') { setOpen(false); setQuery(''); }
    else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (!open) expand();
      else setActive(index => filtered.length ? (index + (event.key === 'ArrowDown' ? 1 : filtered.length - 1)) % filtered.length : 0);
    } else if (event.key === 'Enter') {
      event.preventDefault(); if (open) choose(filtered[active]); else expand();
    }
  }

  if (useCards) return <fieldset className="registration-room-choices" disabled={disabled} aria-describedby={describedBy} aria-invalid={Boolean(error)}>
    <legend className="sr-only">Parcel room (required)</legend>
    <div className={`registration-room-grid${rooms.length === 2 ? ' is-pair' : ''}`}>
      {rooms.map((room, index) => <label key={room.id} className="registration-room-option">
        <input ref={index === 0 ? controlRef : undefined} type="radio" name={`${id}-room`} value={room.id} checked={room.id === value}
          onChange={() => onChange(room.id)} aria-describedby={describedBy} />
        <span className="registration-room-card">
          <span className="registration-room-art" aria-hidden="true" />
          <span className="registration-room-name">{room.name}</span>
          <span className="registration-room-radio" aria-hidden="true" />
        </span>
      </label>)}
    </div>
  </fieldset>;

  return <div className="registration-room-picker" ref={root}>
    <label htmlFor={`${id}-input`}>Parcel room <em>*</em></label>
    <div className={`registration-room-combobox${open ? ' is-open' : ''}`}>
      {open ? <Search size={18} aria-hidden="true" /> : <MapPin size={18} aria-hidden="true" />}
      <input ref={controlRef} id={`${id}-input`} role="combobox" aria-autocomplete="list" autoComplete="off" maxLength={120}
        value={open ? query : selected?.name || ''} placeholder={open ? 'Search parcel rooms...' : 'Parcel Room'}
        disabled={unavailable} aria-expanded={open} aria-controls={`${id}-options`} aria-required="true" aria-invalid={Boolean(error)}
        aria-describedby={describedBy} aria-activedescendant={open && filtered[active] ? `${id}-${filtered[active].id}` : undefined}
        onFocus={() => { if (!open) expand(); }} onClick={() => { if (!open) expand(); }}
        onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }} onKeyDown={keyDown} />
      <button type="button" tabIndex={-1} disabled={unavailable} aria-label="Show parcel rooms" title="Show parcel rooms"
        onMouseDown={event => event.preventDefault()} onClick={() => { if (open) { setOpen(false); setQuery(''); } else { expand(); root.current?.querySelector('input')?.focus(); } }}><ChevronDown size={18} aria-hidden="true" /></button>
    </div>
    {open && <div className="registration-room-options" role="listbox" id={`${id}-options`} aria-label="Parcel rooms">
      {filtered.length ? filtered.map((room, index) => <div key={room.id} ref={node => { options.current[index] = node; }} id={`${id}-${room.id}`}
        role="option" aria-selected={room.id === value} className={`registration-room-result${index === active ? ' is-active' : ''}`}
        onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(room)}>
        <MapPin size={17} aria-hidden="true" /><span>{room.name}</span>{room.id === value && <Check size={17} aria-hidden="true" />}
      </div>) : <div className="registration-room-no-results" role="status">No parcel rooms found.</div>}
    </div>}
  </div>;
});
