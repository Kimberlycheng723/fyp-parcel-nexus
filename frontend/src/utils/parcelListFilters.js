import { malaysiaToday } from './adminDashboard.js';

export const PARCEL_SORT_OPTIONS = [
  { value: 'registered_newest', label: 'Newest Registered', by: 'created_at', order: 'desc' },
  { value: 'registered_oldest', label: 'Oldest Registered', by: 'created_at', order: 'asc' },
  { value: 'deadline_earliest', label: 'Earliest Deadline', by: 'collection_deadline', order: 'asc' },
  { value: 'collected_newest', label: 'Recently Collected', by: 'collected_at', order: 'desc' },
  { value: 'collected_oldest', label: 'Oldest Collected', by: 'collected_at', order: 'asc' }
];
export const PARCEL_STATUSES = ['ALL', 'UNCOLLECTED', 'PENDING_COLLECTION', 'OVERDUE', 'COLLECTED'];
const overdueBuckets = ['1-7','8-30','31-60','61-plus'];
const dateKeys = ['date_from', 'date_to', 'collected_from', 'collected_to'];
export function defaultParcelSort(status) {
  return ({ UNCOLLECTED: 'registered_oldest', PENDING_COLLECTION: 'registered_oldest', OVERDUE: 'deadline_earliest',
    COLLECTED: 'collected_newest' })[status] || 'registered_newest';
}
export function readParcelFilters(query = '') {
  const params = new URLSearchParams(query);
  const statusParam = params.get('status');
  const requestedStatus = statusParam === 'PENDING_COLLECTION' ? 'UNCOLLECTED'
    : statusParam === 'PENDING' ? 'PENDING_COLLECTION' : statusParam;
  const status = PARCEL_STATUSES.includes(requestedStatus) ? requestedStatus : 'ALL';
  const sort = PARCEL_SORT_OPTIONS.find(option => option.by === params.get('sort_by') && option.order === params.get('sort_order'))?.value || defaultParcelSort(status);
  return { status, sort, search: (params.get('search') || '').slice(0, 120), room: params.get('parcel_room_id') || '',
    overdue_bucket: status === 'OVERDUE' && overdueBuckets.includes(params.get('overdue_bucket')) ? params.get('overdue_bucket') : '',
    ...Object.fromEntries(dateKeys.map(key => [key, params.get(key) || ''])) };
}
export function parcelFilterQuery(filters, { api = false } = {}) {
  const query = new URLSearchParams();
  if (api || filters.status !== 'ALL') query.set('status', !api && filters.status === 'PENDING_COLLECTION' ? 'PENDING' : filters.status);
  if (filters.search.trim()) query.set('search', filters.search.trim());
  if (filters.room) query.set('parcel_room_id', filters.room);
  if (filters.status === 'OVERDUE' && overdueBuckets.includes(filters.overdue_bucket)) query.set('overdue_bucket', filters.overdue_bucket);
  const sort = PARCEL_SORT_OPTIONS.find(option => option.value === filters.sort) || PARCEL_SORT_OPTIONS[0];
  if (api || filters.sort !== defaultParcelSort(filters.status)) {
    query.set('sort_by', sort.by); query.set('sort_order', sort.order);
  }
  for (const key of dateKeys) if (filters[key]) query.set(key, filters[key]);
  if (api) query.set('date_range', 'all');
  return query;
}
export function hasParcelFilters(filters) {
  return !!(filters.search.trim() || filters.room || filters.status !== 'ALL' || filters.sort !== 'registered_newest' || filters.overdue_bucket || dateKeys.some(key => filters[key]));
}
export function dashboardParcelLink(kind, room = '', day = malaysiaToday()) {
  const filters = readParcelFilters();
  filters.room = room;
  if (kind === 'registered') { filters.date_from = day; filters.date_to = day; }
  if (kind === 'collected') { filters.status = 'COLLECTED'; filters.collected_from = day; filters.collected_to = day; }
  if (kind === 'awaiting') filters.status = 'UNCOLLECTED';
  if (kind === 'overdue') filters.status = 'OVERDUE';
  filters.sort = defaultParcelSort(filters.status);
  return '/parcels?' + parcelFilterQuery(filters);
}
export function parcelDateLabel(filters) {
  const collected = filters.collected_from || filters.collected_to;
  const from = collected ? filters.collected_from : filters.date_from;
  const to = collected ? filters.collected_to : filters.date_to;
  if (!from && !to) return '';
  const format = value => {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  };
  const range = from === to ? (from === malaysiaToday() ? 'today' : format(from)) : `${from ? format(from) : 'Any date'} - ${to ? format(to) : 'Any date'}`;
  return `${collected ? 'Collected' : 'Registered'} ${range}`;
}
