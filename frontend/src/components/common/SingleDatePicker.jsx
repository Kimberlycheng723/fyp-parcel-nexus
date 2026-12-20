import { Calendar } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { auditDayKey } from '../../utils/audit.js';
import { useFilterMenuAlignment } from '../../hooks/useFilterMenuAlignment.js';
import { CalendarMonth, calendarMonth } from './CalendarMonth.jsx';

const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function SingleDatePicker({ id, labelId, value, onChange, disabled, invalid, describedBy }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => calendarMonth(new Date(auditDayKey(new Date()))));
  const root = useRef(null), trigger = useRef(null), panel = useRef(null);
  useFilterMenuAlignment(panel, open && !disabled, month);

  useEffect(() => {
    if (!open || disabled) return;
    panel.current?.focus({ preventScroll: true });
    const dismiss = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, disabled]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return <div className="date-range-filter single-date-picker" ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" className="single-date-trigger" id={id}
      aria-labelledby={`${labelId} ${id}-value`} aria-expanded={open && !disabled}
      aria-controls={open && !disabled ? `${id}-calendar` : undefined} aria-invalid={invalid} aria-describedby={describedBy} disabled={disabled}
      onClick={() => {
        if (open) { close(); return; }
        setMonth(calendarMonth(new Date(value || auditDayKey(new Date()))));
        setOpen(true);
      }}>
      <Calendar size={16} aria-hidden="true" />
      <span id={`${id}-value`} className={value ? undefined : 'is-placeholder'}>{value ? dateLabel.format(new Date(value)) : 'Select a date'}</span>
    </button>
    {open && !disabled && <div className="date-range-calendar" id={`${id}-calendar`} ref={panel} role="group" tabIndex={-1} aria-label="Choose a delivery date"
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
      <CalendarMonth month={month} onMonthChange={setMonth} isSelected={day => day === value}
        onSelect={day => { onChange(day); close(); }} />
    </div>}
  </div>;
}
