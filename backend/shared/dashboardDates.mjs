const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function analyticsDateRangeLabel({ from, to }) {
  const start = new Date(from + 'T00:00:00Z'), end = new Date(to + 'T00:00:00Z');
  const startDate = start.getUTCFullYear() === end.getUTCFullYear() ? shortDate : fullDate;
  return `${startDate.format(start)} \u2013 ${fullDate.format(end)}`;
}
