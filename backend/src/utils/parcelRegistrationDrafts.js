import { isDraftUuid, parseDraftVersion } from './issueDrafts.js';
import { isRegistrationPhotoPath, MAX_REGISTRATION_PARCELS } from './parcelRegistrationValidation.js';
export { parseDraftVersion };

const photoPath = value => value === null || isRegistrationPhotoPath(value);
const text = (value, max) => typeof value === 'string' && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
const optionalId = value => value === '' || isDraftUuid(value);
export function validateRegistrationDraft(input) {
  const defaults = { step: 1, selectedRoomId: '', selectedCourierId: '', deliveryCountry: null, deliveryCountryCode: '+60', deliveryPhoneNumber: '', unitSearch: '', selectedUnitId: null, trackingNumber: '', photoUrl: null, sessionStartedAt: null, parcels: [] };
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !Object.hasOwn(defaults, key))) return { error: 'INVALID_REGISTRATION_DRAFT' };
  const value = { ...defaults, ...input };
  if (![1, 2, 3].includes(value.step) || !optionalId(value.selectedRoomId) || !optionalId(value.selectedCourierId)
    || (value.selectedUnitId !== null && !isDraftUuid(value.selectedUnitId)) || !/^\+\d{1,4}$/.test(value.deliveryCountryCode)
    || (value.deliveryCountry !== null && (typeof value.deliveryCountry !== 'string' || !/^[A-Z]{2}$/.test(value.deliveryCountry)))
    || !text(value.deliveryPhoneNumber, 40) || !text(value.unitSearch, 120) || !text(value.trackingNumber, 120)
    || !photoPath(value.photoUrl) || (value.sessionStartedAt !== null && (!text(value.sessionStartedAt, 40) || !Number.isFinite(Date.parse(value.sessionStartedAt))))
    || !Array.isArray(value.parcels) || value.parcels.length > MAX_REGISTRATION_PARCELS) return { error: 'INVALID_REGISTRATION_DRAFT' };
  const localIds = new Set();
  for (const parcel of value.parcels) {
    if (!parcel || typeof parcel !== 'object' || Array.isArray(parcel) || Object.keys(parcel).some(key => !['localId','unitId','trackingNumber','roomId','photoUrl'].includes(key))
      || !text(parcel.localId, 100) || !/^[a-zA-Z0-9-]+$/.test(parcel.localId) || localIds.has(parcel.localId)
      || !isDraftUuid(parcel.unitId) || !isDraftUuid(parcel.roomId) || !text(parcel.trackingNumber, 120) || !parcel.trackingNumber.trim() || !photoPath(parcel.photoUrl)) return { error: 'INVALID_REGISTRATION_DRAFT' };
    localIds.add(parcel.localId);
  }
  return { value };
}
