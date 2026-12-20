import { Calendar } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { analyticsDateRangeLabel } from '../../../../backend/shared/dashboardDates.mjs';
import { useFilterMenuAlignment } from '../../hooks/useFilterMenuAlignment.js';
import { MobileFilterContext } from './MobileFilters.jsx';
import { ParcelFilterDropdown } from './ParcelFilterDropdown.jsx';

import { CalendarMonth, calendarMonth } from './CalendarMonth.jsx';

export function DateRangeFilter({ options, value, customValue, from, to, max, onPreset, onRange, className, openFilter, setOpenFilter }) {
  const mobile = useContext(MobileFilterContext);
  const id = useId();
  const root = useRef(null), panel = useRef(null);
  const [local, setLocal] = useState(null);
  const setOpen = setOpenFilter || setLocal;
  const open = (setOpenFilter ? openFilter : local) === 'date-calendar';
  const [start, setStart] = useState('');
  const [previewEnd, setPreviewEnd] = useState('');
  const [month, setMonth] = useState(() => calendarMonth(new Date(max)));
  const selectedOptions = options.map(option => option.value === customValue && value === customValue && from && to
    ? { ...option, label: analyticsDateRangeLabel({ from, to }) } : option);

  useFilterMenuAlignment(panel, open && !mobile, month);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(null);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, setOpen]);

  function close() {
    setOpen(null);
    root.current?.querySelector('.parcel-filter-trigger, input:checked')?.focus({ preventScroll: true });
  }
  function openCalendar() {
    setStart('');
    setPreviewEnd('');
    setMonth(calendarMonth(new Date(value === customValue && from ? from : max)));
    setOpen('date-calendar');
  }
  function select(day) {
    if (!start) { setStart(day); return; }
    const [first, last] = [start, day].sort();
    onRange(first, last);
    close();
  }

  return <div className="date-range-filter" ref={root}>
    <ParcelFilterDropdown id="date" className={className} label="Date:" ariaLabel="Date range" icon={Calendar}
      options={selectedOptions} value={value} openFilter={setOpenFilter ? openFilter : local} setOpenFilter={setOpen}
      onChange={choice => choice === customValue ? openCalendar() : onPreset(choice)} />
    {mobile && value === customValue && <button type="button" className="date-range-mobile-edit" onClick={openCalendar}
      aria-expanded={open} aria-controls={open ? id : undefined}>Change Date Range</button>}
    {open && <div className="date-range-calendar" id={id} ref={panel} role="group" tabIndex={-1} aria-label="Choose a date range"
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
      <CalendarMonth month={month} onMonthChange={setMonth} max={max}
        isSelected={key => start ? key === start : value === customValue && key >= from && key <= to}
        onSelect={select} start={start} previewEnd={previewEnd} onPreview={setPreviewEnd}>
        <p aria-live="polite">{start ? 'Select the end date' : 'Select the start date'}</p>
      </CalendarMonth>
    </div>}
  </div>;
}
