const columns = {
  created_at: 'p.created_at', updated_at: 'p.updated_at', tracking_number: 'p.tracking_number',
  status: 'p.status', collection_deadline: 'p.collection_deadline', collected_at: 'p.collected_at',
  unit: 'u.full_unit_code', courier: 'c.courier_name'
};

export function parcelSorting(filters = {}) {
  const defaults = {
    PENDING_COLLECTION: ['created_at', 'asc'], UNCOLLECTED: ['created_at', 'asc'],
    OVERDUE: ['collection_deadline', 'asc'], COLLECTED: ['collected_at', 'desc']
  };
  const [defaultBy, defaultOrder] = defaults[String(filters.status).toUpperCase()] || ['created_at', 'desc'];
  const by = filters.sort_by ?? defaultBy;
  const order = filters.sort_order ?? (by === defaultBy ? defaultOrder : 'desc');
  if (typeof by !== 'string' || !Object.hasOwn(columns, by) || typeof order !== 'string' || !['asc', 'desc'].includes(order.toLowerCase())) return { error: 'INVALID_SORT' };
  const direction = order.toLowerCase();
  return {
    sort_by: by, sort_order: direction,
    sql: `${columns[by]} ${direction.toUpperCase()} NULLS LAST, ${by === 'created_at' ? '' : 'p.created_at DESC, '}p.parcel_id DESC`
  };
}
