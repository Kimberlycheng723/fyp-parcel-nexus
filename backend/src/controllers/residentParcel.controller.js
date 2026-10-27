import {
  getResidentParcelById,
  getResidentCollectionPhoto,
  getResidentParcelSummary,
  listResidentParcels
} from "../services/residentParcel.service.js";
import { PARCEL_ROOM_ERROR_RESPONSES } from "../utils/parcelRoomValidation.js";
import { COLLECTION_PHOTO_DIR } from '../services/collectionVerification.service.js';

function residentParcelErrorResponse(error) {
  const responses = {
    ...PARCEL_ROOM_ERROR_RESPONSES,
    FORBIDDEN: [403, "Only residents can access resident parcel records."],
    RESIDENT_UNIT_NOT_FOUND: [404, "Resident unit is not assigned."],
    INVALID_TAB: [400, "Tab must be pending or history."],
    INVALID_SORT: [400, "Choose a valid parcel sort order."],
    INVALID_PARCEL_ID: [400, "Parcel ID format is invalid."],
    PARCEL_NOT_FOUND: [404, "Parcel record was not found."],
    COLLECTION_PHOTO_NOT_FOUND: [404, "Collection photo was not found."]
  };

  const [status, message] = responses[error] || [500, "Unable to complete resident parcel request."];
  return { status, body: { message } };
}

export async function getSummary(req, res) {
  const result = await getResidentParcelSummary({
    requester: req.user
  });

  if (result.error) {
    const response = residentParcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function listParcels(req, res) {
  const result = await listResidentParcels({
    requester: req.user,
    filters: req.query
  });

  if (result.error) {
    const response = residentParcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getParcel(req, res) {
  const result = await getResidentParcelById({
    requester: req.user,
    parcelId: req.params.parcelId?.trim()
  });

  if (result.error) {
    const response = residentParcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getCollectionPhoto(req, res, next) {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  const result = await getResidentCollectionPhoto({ requester: req.user, parcelId: req.params.parcelId?.trim() });
  if (result.error) {
    const response = residentParcelErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }
  res.type(result.file.mime);
  res.set('Content-Disposition', 'inline');
  return res.sendFile(result.file.filename, { root: COLLECTION_PHOTO_DIR, cacheControl: false, dotfiles: 'deny' }, error => {
    if (!error) return;
    if (!res.headersSent && (error.code === 'ENOENT' || error.status === 404)) return res.status(404).json({ message: 'Collection photo was not found.' });
    if (!res.headersSent) next(error);
    else res.destroy();
  });
}
