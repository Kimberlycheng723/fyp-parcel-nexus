import { ChevronLeft, ChevronRight } from 'lucide-react';

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });
export const calendarMonth = (date, offset = 0) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
const dateKey = date => date.toISOString().slice(0, 10);

export function CalendarMonth({ month, onMonthChange, max, isSelected, onSelect, start, previewEnd, onPreview, children }) {
  const offset = (month.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
  return <>
    <header>
      <button type="button" aria-label="Previous month" onClick={() => onMonthChange(calendarMonth(month, -1))}><ChevronLeft size={18} /></button>
      <strong aria-live="polite">{monthLabel.format(month)}</strong>
      <button type="button" aria-label="Next month" disabled={Boolean(max && dateKey(calendarMonth(month, 1)) > max)} onClick={() => onMonthChange(calendarMonth(month, 1))}><ChevronRight size={18} /></button>
    </header>
    {children}
    <div className="date-range-days" onPointerLeave={() => onPreview?.('')}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) onPreview?.(''); }}>
      {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(day => <span key={day} aria-hidden="true">{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`space-${index}`} aria-hidden="true" />)}
      {Array.from({ length: days }, (_, index) => {
        const date = new Date(month);
        date.setUTCDate(index + 1);
        const key = dateKey(date);
        const disabled = Boolean(max && key > max);
        const preview = start && previewEnd && ((key >= start && key <= previewEnd) || (key >= previewEnd && key <= start));
        const column = (offset + index) % 7;
        return <button key={key} type="button" disabled={disabled} aria-pressed={isSelected(key)} data-range-preview={preview || undefined}
          data-preview-first={preview && (column === 0 || index === 0 || key === (start < previewEnd ? start : previewEnd)) || undefined}
          data-preview-last={preview && (column === 6 || index === days - 1 || key === (start > previewEnd ? start : previewEnd)) || undefined}
          onPointerEnter={event => { if (start && event.pointerType !== 'touch') onPreview?.(disabled ? '' : key); }}
          onFocus={event => { if (start && event.currentTarget.matches(':focus-visible')) onPreview?.(key); }}
          aria-label={dayLabel.format(date)} onClick={() => onSelect(key)}>{index + 1}</button>;
      })}
    </div>
  </>;
}
