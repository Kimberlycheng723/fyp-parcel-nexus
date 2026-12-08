import { malaysiaToday, shiftDashboardDate } from './adminDashboard.js';

export const ANALYTICS_PRESETS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['month', 'This month'], ['last-month', 'Last month'], ['custom', 'Custom']];
export const ANALYTICS_REPORTS = [['full', 'Full analytics report'], ['parcels', 'Parcel report'], ['disputes', 'Issue report'], ['system', 'System summary']];
export function analyticsRange(preset, today = malaysiaToday()) {
  if (preset === 'last-month') {
    const to = shiftDashboardDate(today.slice(0, 8) + '01', -1);
    return { from: to.slice(0, 8) + '01', to };
  }
  return { from: preset === 'month' ? today.slice(0, 8) + '01' : shiftDashboardDate(today, preset === '7' ? -6 : preset === '90' ? -89 : -29), to: today };
}
export function analyticsGrouping(preset, { from, to }) {
  if (preset === '7') return { allowed: ['day'], defaultGroup: 'day' };
  if (preset === '90') return { allowed: ['day', 'week', 'month'], defaultGroup: 'week' };
  if (preset !== 'custom') return { allowed: ['day', 'week'], defaultGroup: 'day' };
  if (!validAnalyticsRange(from, to, to)) return { allowed: ['day'], defaultGroup: 'day' };
  const start = new Date(from + 'T00:00:00Z'), end = new Date(to + 'T00:00:00Z');
  const days = (end - start) / 86400000 + 1;
  const allowed = ['day', ...(days >= 21 ? ['week'] : []), ...(days >= 90 ? ['month'] : [])];
  const weekStart = new Date(start);
  weekStart.setUTCDate(weekStart.getUTCDate() - (weekStart.getUTCDay() + 6) % 7);
  const points = { day: days, week: Math.floor((end - weekStart) / (7 * 86400000)) + 1,
    month: (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1 };
  // Keep approximately one month's worth of points before stepping up a grouping.
  return { allowed, defaultGroup: allowed.find(group => points[group] <= 31) || allowed.at(-1) };
}
export function validAnalyticsRange(from, to, today = malaysiaToday()) {
  const valid = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value + 'T00:00:00Z').getTime()) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
  return valid(from) && valid(to) && from <= to && to <= today && (new Date(to) - new Date(from)) / 86400000 < 366;
}
export const analyticsNumber = value => Number(value || 0).toLocaleString('en-MY', { maximumFractionDigits: 1 });
export function dashboardTrendRange(group, today = malaysiaToday()) {
  if (group !== 'month') return analyticsRange(group === 'week' ? '90' : '30', today);
  const start = new Date(today.slice(0, 8) + '01T00:00:00Z');
  start.setUTCMonth(start.getUTCMonth() - 11);
  return { from: start.toISOString().slice(0, 10), to: today };
}
export function analyticsDateRangeLabel({ from, to }) {
  const start = new Date(from + 'T00:00:00Z'), end = new Date(to + 'T00:00:00Z');
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const format = (date, year) => new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC'
  }).format(date);
  return `${format(start, !sameYear)} \u2013 ${format(end, true)}`;
}
export function weeklyParcelVolume(dailyRows) {
  const weeks = new Map();
  const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  for (const { key, registered, collected } of dailyRows) {
    const date = new Date(key + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const monday = date.toISOString().slice(0, 10);
    if (!weeks.has(monday)) weeks.set(monday, { key: monday, label: 'Week of ' + dateLabel.format(date), registered: 0, collected: 0 });
    const week = weeks.get(monday);
    week.registered += registered;
    week.collected += collected;
  }
  return [...weeks.values()];
}
export function analyticsDuration(value) {
  if (value === null || value === undefined) return 'Not recorded';
  const amount = value < 24 ? value : value / 24, unit = value < 24 ? 'hour' : 'day';
  return analyticsNumber(amount) + ' ' + unit + (Math.round(amount * 10) / 10 === 1 ? '' : 's');
}
export function analyticsScale(values, count = true) {
  const max = Math.max(count ? 4 : 1, ...values.filter(value => value !== null).map(Number));
  const raw = max / 4, base = 10 ** Math.floor(Math.log10(raw));
  const chosen = [1, 2, 2.5, 5, 10].find(value => value * base >= raw) * base;
  const step = Math.max(count ? 1 : .1, count ? Math.ceil(chosen) : chosen);
  const ceiling = Math.ceil(max / step) * step;
  return { ceiling, ticks: Array.from({ length: Math.round(ceiling / step) + 1 }, (_, index) => index * step) };
}
