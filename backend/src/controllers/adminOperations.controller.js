import { getAdminOperations } from '../services/adminOperations.service.js';

const errors = {
  FORBIDDEN: [403, 'Only Admin can use this dashboard.'], INVALID_ROOM: [400, 'Choose a valid parcel room.'], ROOM_NOT_FOUND: [404, 'The selected parcel room no longer exists.'],
  INVALID_DATE_RANGE: [400, 'Choose valid start and end dates, no more than 366 days apart.'], INVALID_PAGE: [400, 'Choose a valid page number.'],
  INVALID_SEARCH: [400, 'Search text must be no more than 120 characters.'], INVALID_TREND_GROUP: [400, 'Choose hour of day or day of week.'],
  INVALID_PRIORITY_FILTER: [400, 'Choose My Issues or escalated cases.']
};
function respondError(res, result) {
  const [status, message] = errors[result.error] || [500, 'Unable to load dashboard data.'];
  return res.status(status).json({ message });
}
export async function getOperations(req, res) {
  const result = await getAdminOperations({ requester: req.user, filters: req.query });
  return result.error ? respondError(res, result) : res.json(result);
}
