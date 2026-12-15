import { malaysiaToday, shiftDashboardDate } from './adminDashboard.js';
export { analyticsDateRangeLabel } from '../../../backend/shared/dashboardDates.mjs';

export function analyticsRange(preset, today = malaysiaToday()) {
  if (preset === 'last-month') {
    const to = shiftDashboardDate(today.slice(0, 8) + '01', -1);
    return { from: to.slice(0, 8) + '01', to };
  }
  return { from: preset === 'month' ? today.slice(0, 8) + '01' : shiftDashboardDate(today, preset === '7' ? -6 : preset === '90' ? -89 : -29), to: today };
}
export const analyticsNumber = value => Number(value || 0).toLocaleString('en-MY', { maximumFractionDigits: 1 });
export function dashboardTrendRange(group, today = malaysiaToday()) {
  if (group !== 'month') return analyticsRange(group === 'week' ? '90' : '30', today);
  const start = new Date(today.slice(0, 8) + '01T00:00:00Z');
  start.setUTCMonth(start.getUTCMonth() - 11);
  return { from: start.toISOString().slice(0, 10), to: today };
}
export function analyticsScale(values, count = true) {
  const max = Math.max(count ? 4 : 1, ...values.filter(value => value !== null).map(Number));
  const raw = max / 4, base = 10 ** Math.floor(Math.log10(raw));
  const chosen = [1, 2, 2.5, 5, 10].find(value => value * base >= raw) * base;
  const step = Math.max(count ? 1 : .1, count ? Math.ceil(chosen) : chosen);
  const ceiling = Math.ceil(max / step) * step;
  return { ceiling, ticks: Array.from({ length: Math.round(ceiling / step) + 1 }, (_, index) => index * step) };
}
