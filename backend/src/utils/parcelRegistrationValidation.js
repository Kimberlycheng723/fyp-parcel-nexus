import { isDraftUuid } from './issueDrafts.js';
import { isValidAccountPhone, normalizeRequiredString } from './userValidation.js';
import { validateParcelRoomId } from './parcelRoomValidation.js';

export const MAX_REGISTRATION_PARCELS = 200;
export const isRegistrationPhotoPath = value => typeof value === 'string'
  && /^\/uploads\/parcels\/\d+-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/i.test(value);

export function validateRegistrationParcel(parcel) {
  if (!parcel || typeof parcel !== 'object' || Array.isArray(parcel)) return { error: 'PARCELS_REQUIRED' };
  const unit_id = normalizeRequiredString(parcel.unit_id);
  const tracking_number = normalizeRequiredString(parcel.tracking_number);
  if (!unit_id) return { error: 'UNIT_REQUIRED' };
  if (!isDraftUuid(unit_id)) return { error: 'INVALID_UNIT_ID' };
  if (!tracking_number) return { error: 'TRACKING_NUMBER_REQUIRED' };
  if (tracking_number.length > 120 || /[\x00-\x1f\x7f]/.test(tracking_number)) return { error: 'INVALID_TRACKING_NUMBER' };
  return { value: { unit_id: unit_id.toLowerCase(), tracking_number } };
}

export function validateRegistrationSession(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'PARCELS_REQUIRED' };
  const courierId = normalizeRequiredString(input.courier_id);
  const deliveryPersonContact = normalizeRequiredString(input.delivery_person_contact);
  if (!courierId) return { error: 'COURIER_REQUIRED' };
  if (!isDraftUuid(courierId)) return { error: 'INVALID_COURIER_ID' };
  if (!deliveryPersonContact) return { error: 'DELIVERY_CONTACT_REQUIRED' };
  if (!/^\+[1-9]\d{1,14}$/.test(deliveryPersonContact) || !isValidAccountPhone(deliveryPersonContact)) return { error: 'INVALID_DELIVERY_CONTACT' };
  if (!Array.isArray(input.parcels) || !input.parcels.length) return { error: 'PARCELS_REQUIRED' };
  if (input.parcels.length > MAX_REGISTRATION_PARCELS) return { error: 'PARCEL_BATCH_TOO_LARGE' };
  const parcels = [], trackingNumbers = new Set();
  for (const parcel of input.parcels) {
    const validation = validateRegistrationParcel(parcel);
    if (validation.error) return validation;
    const room = validateParcelRoomId(parcel.parcel_room_id);
    if (room.error) return room;
    const photo = parcel.parcel_photo_url ?? null;
    if (photo !== null && !isRegistrationPhotoPath(photo)) return { error: 'INVALID_PARCEL_PHOTO', errors: validation.value };
    const tracking = validation.value.tracking_number.toLowerCase();
    if (trackingNumbers.has(tracking)) return { error: 'DUPLICATE_TRACKING_IN_SESSION', errors: validation.value };
    trackingNumbers.add(tracking);
    parcels.push({ ...validation.value, parcel_photo_url: photo, parcel_room_id: room.parcelRoomId });
  }
  return { value: { courierId, deliveryPersonContact, parcels } };
}
