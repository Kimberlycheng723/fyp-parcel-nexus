import { validateParcelRoomId } from './parcelRoomValidation.js';

export function validateGuardOperationsFilters(filters = {}) {
  const value = { summary_room_id: null, priority_filter: filters.priority_filter ?? 'MY_REVIEW', priority_page: Number(filters.priority_page ?? 1) };
  if (!['MY_REVIEW', 'OPEN'].includes(value.priority_filter)) return { error: 'INVALID_PRIORITY_FILTER' };
  const page = filters.priority_page ?? 1;
  if (!['string', 'number'].includes(typeof page) || !Number.isInteger(value.priority_page) || value.priority_page < 1 || value.priority_page > 100000) return { error: 'INVALID_PAGE' };
  const room = filters.summary_room_id;
  if (room !== undefined && room !== '') {
    if (room === 'unassigned') value.summary_room_id = room;
    else {
      const result = validateParcelRoomId(room);
      if (result.error) return { error: 'INVALID_PARCEL_ROOM_ID' };
      value.summary_room_id = result.parcelRoomId;
    }
  }
  return { value };
}
