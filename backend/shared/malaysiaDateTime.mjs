const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric'
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export function formatMalaysiaDateTime(value, { date = true, time = true, fallback = '\u2014' } = {}) {
  if (!value) return fallback;
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return fallback;
  return [...(date ? [dateFormat.format(timestamp)] : []), ...(time ? [timeFormat.format(timestamp)] : [])].join(' \u00b7 ');
}
