import { registerParcelSession } from "../services/parcelRegistration.service.js";
import { PARCEL_ROOM_ERROR_RESPONSES } from "../utils/parcelRoomValidation.js";
import { registrationDraft } from '../services/parcelRegistrationDraft.service.js';

function registrationErrorResponse(error) {
  const responses = {
    ...PARCEL_ROOM_ERROR_RESPONSES,
    INVALID_DRAFT_VERSION: [400, 'Reload the registration before saving your progress.'],
    INVALID_REGISTRATION_DRAFT: [400, 'Registration progress contains invalid or oversized information.'],
    REGISTRATION_DRAFT_CONFLICT: [409, 'This registration changed in another tab. Your saved progress was not overwritten. Reopen the registration to load the latest version.'],
    COURIER_REQUIRED: [400, "Courier company is required."],
    DELIVERY_CONTACT_REQUIRED: [400, "Please enter delivery person contact number"],
    PARCELS_REQUIRED: [400, "At least one parcel is required."],
    UNIT_REQUIRED: [400, "Unit is required for each parcel."],
    TRACKING_NUMBER_REQUIRED: [400, "Tracking number is required for each parcel."],
    DUPLICATE_TRACKING_IN_SESSION: [
      409,
      "This tracking number is already in this courier registration session."
    ],
    COURIER_NOT_FOUND: [404, "Courier company was not found or is not active."],
    UNIT_NOT_FOUND: [404, "Unit not found. Please ask Admin to create the resident/unit account first."],
    TRACKING_ALREADY_EXISTS: [409, "This tracking number already exists for the selected courier company."],
    FORBIDDEN: [403, "You do not have permission to register parcels."]
  };

  const [status, message] = responses[error] || [500, "Unable to complete parcel registration."];
  return { status, body: { message, code: error } };
}

export async function handleRegistrationDraft(req, res) {
  const result = await registrationDraft({ requester: req.user, action: req.method, input: req.body });
  res.set('Cache-Control', 'private, no-store');
  if (result.error) { const response = registrationErrorResponse(result.error); return res.status(response.status).json(response.body); }
  return res.json(result);
}

export async function uploadParcelPhoto(req, res) {
  if (!req.file) {
    return res.status(400).json({
      message: "Parcel photo file is required."
    });
  }

  return res.status(201).json({
    parcel_photo_url: `/uploads/parcels/${req.file.filename}`,
    original_filename: req.file.originalname,
    stored_filename: req.file.filename,
    mime_type: req.file.mimetype,
    size_bytes: req.file.size
  });
}

export async function createParcelRegistrationSession(req, res) {
  const result = await registerParcelSession({
    requester: req.user,
    input: req.body
  });

  if (result.error) {
    const response = registrationErrorResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.status(201).json(result);
}
