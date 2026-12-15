import {
  exportParcels,
  getParcelById,
  getParcelStatusOptions,
  getParcelSummary,
  listParcels,
  softDeleteParcel,
  updateParcel,
  updateParcelStatus
} from "../services/parcel.service.js";
import { PARCEL_ROOM_ERROR_RESPONSES } from "../utils/parcelRoomValidation.js";
import { getParcelHistory, getStaffParcelCollectionPhoto, getParcelHistoryResidentPhoto } from '../services/parcelHistory.service.js';

function parcelErrorResponse(error) {
  const responses = {
    ...PARCEL_ROOM_ERROR_RESPONSES,
    INVALID_PARCEL_UPDATES: [400, "Parcel updates must be an object."],
    PARCEL_READ_ONLY_FIELDS: [400, 'Registered by and parcel date/time fields are read-only.'],
    REGISTRATION_PHOTO_REMOVAL_NOT_ALLOWED: [400, 'Registration photos cannot be removed. Please replace the photo instead.'],
    UNIT_CHANGE_REASON_REQUIRED: [400, 'Please give a reason for changing the unit.'],
    UNIT_CHANGE_REASON_TOO_LONG: [400, 'The unit-change reason must be 500 characters or fewer.'],
    ROOM_CHANGE_REASON_REQUIRED: [400, 'Please give a reason for changing the parcel room.'],
    ROOM_CHANGE_REASON_TOO_LONG: [400, 'The parcel-room change reason must be 500 characters or fewer.'],
    UNIT_RESIDENT_REQUIRED: [400, 'The selected unit needs an active or pending resident account.'],
    PARCEL_COLLECTION_IN_PROGRESS: [409, 'This parcel is being verified for collection. End that verification session before changing its unit.'],
    COLLECTED_PARCEL_TRACKING_LOCKED: [403, 'The tracking number of a collected parcel cannot be changed.'],
    FORBIDDEN: [403, "You do not have permission to access parcel management."],
    FORBIDDEN_DELETE: [403, "Only Admin can delete parcel records."],
    FORBIDDEN_EXPORT: [403, "Only Admin can export parcel records."],
    PARCEL_NOT_FOUND: [404, "Parcel record was not found."],
    COLLECTION_PHOTO_NOT_FOUND: [404, 'No collection photo is available for this parcel.'],
    HISTORY_PROFILE_PHOTO_NOT_FOUND: [404, 'No profile photo is available for this activity.'],
    PARCEL_NOT_COLLECTED: [409, 'Only a collected parcel can be changed to Pending Collection. Refresh the parcel and try again.'],
    COLLECTION_CORRECTION_REASON_REQUIRED: [400, 'Please give a reason for changing the collection status.'],
    COLLECTION_CORRECTION_REASON_TOO_LONG: [400, 'The reason must be 500 characters or fewer.'],
    INVALID_STATUS: [400, "Choose a valid parcel status."],
    INVALID_OVERDUE_BUCKET: [400, "Choose a valid overdue age group."],
    INVALID_SORT: [400, "Choose a valid parcel sort order."],
    INVALID_REGISTRATION_DATE_FILTER: [400, "Registration dates must be valid YYYY-MM-DD dates, with the start on or before the end."],
    INVALID_STORED_STATUS: [400, "Parcel status must be PENDING_COLLECTION or COLLECTED."],
    COLLECTION_STATUS_RESTRICTED: [
      400,
      "Parcel collection status is managed through collection verification."
    ],
    INVALID_DATE_RANGE: [400, "Date range must be last_7_days, last_30_days, last_90_days, or all."],
    INVALID_COLLECTION_DATE_FILTER: [400, "Collection dates must be valid YYYY-MM-DD dates, with the start on or before the end."],
    TRACKING_NUMBER_REQUIRED: [400, "Tracking number is required."],
    DELIVERY_CONTACT_REQUIRED: [400, "Delivery person contact number is required."],
    COURIER_REQUIRED: [400, "Courier company is required."],
    UNIT_REQUIRED: [400, "Unit is required."],
    COURIER_NOT_FOUND: [404, "Courier company was not found or is not active."],
    UNIT_NOT_FOUND: [404, "Unit was not found."],
    TRACKING_ALREADY_EXISTS: [409, "This tracking number already exists for the selected courier company."],
    INVALID_COLLECTION_DEADLINE: [400, "Collection deadline must be a valid date and time."]
  };

  const [status, message] = responses[error] || [500, "Unable to complete parcel request."];
  return { status, body: { message } };
}

function isValidUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function ensureValidParcelId(req, res) {
  const parcelId = req.params.parcelId?.trim();

  if (!isValidUuid(parcelId)) {
    res.status(400).json({
      message: "Parcel ID format is invalid."
    });
    return false;
  }

  req.params.parcelId = parcelId;
  return true;
}

export async function getSummary(req, res) {
  const result = await getParcelSummary({
    requester: req.user
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function listParcelRecords(req, res) {
  const result = await listParcels({
    requester: req.user,
    filters: req.query
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getParcelRecord(req, res) {
  if (!ensureValidParcelId(req, res)) {
    return;
  }

  const result = await getParcelById({
    requester: req.user,
    parcelId: req.params.parcelId,
    includeDeleted: String(req.query.include_deleted).toLowerCase() === "true"
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getParcelHistoryRecord(req, res) {
  if (!ensureValidParcelId(req, res)) return;
  const result = await getParcelHistory(req.user, req.params.parcelId, req.query);
  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }
  return res.json(result);
}

export async function getParcelHistoryResidentPhotoRecord(req, res) {
  if (!ensureValidParcelId(req, res)) return;
  const result = await getParcelHistoryResidentPhoto(req.user, req.params.parcelId, req.params.eventId);
  res.set('Cache-Control', 'private, no-store');
  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }
  res.set({ 'Content-Type': result.mime, 'X-Content-Type-Options': 'nosniff' });
  return res.send(result.content);
}

export async function getParcelCollectionPhotoRecord(req, res) {
  if (!ensureValidParcelId(req, res)) return;
  const result = await getStaffParcelCollectionPhoto(req.user, req.params.parcelId, req.query.history_event);
  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }
  res.set({ 'Content-Type': result.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  return res.sendFile(result.filename, { root: result.root }, error => {
    if (error && !res.headersSent) res.status(error.status === 404 ? 404 : 500).json({ message: 'Collection photo unavailable.' });
  });
}

export async function updateParcelRecord(req, res) {
  if (!ensureValidParcelId(req, res)) {
    return;
  }

  const result = await updateParcel({
    requester: req.user,
    parcelId: req.params.parcelId,
    updates: req.body
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function updateParcelRecordStatus(req, res) {
  if (!ensureValidParcelId(req, res)) {
    return;
  }

  const result = await updateParcelStatus({
    requester: req.user,
    parcelId: req.params.parcelId,
    status: req.body.status,
    reason: req.body.reason
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function deleteParcelRecord(req, res) {
  if (!ensureValidParcelId(req, res)) {
    return;
  }

  const result = await softDeleteParcel({
    requester: req.user,
    parcelId: req.params.parcelId
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function exportParcelRecords(req, res) {
  const result = await exportParcels({
    requester: req.user,
    filters: req.query
  });

  if (result.error) {
    const response = parcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export function getStatusOptions(req, res) {
  return res.json(getParcelStatusOptions());
}
