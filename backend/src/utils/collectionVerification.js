import crypto from "node:crypto";

export const COLLECTION_PHOTO_LIMIT = 5 * 1024 * 1024;
export const VERIFICATION_MINUTES = 15;
export const MAX_BARCODE_ATTEMPTS = 30;
export const COLLECTION_ERRORS = Object.freeze({
  FORBIDDEN: [403, "You do not have permission to access this collection verification."],
  INVALID_ID: [400, "Session and parcel IDs must be valid UUIDs."],
  SESSION_NOT_FOUND: [404, "Collection verification was not found."],
  SESSION_EXPIRED: [410, "Collection verification has expired. Generate a new QR code."],
  SESSION_INACTIVE: [409, "This verification session is no longer active."],
  PARCEL_NOT_IN_SESSION: [404, "Parcel was not found in this verification session."],
  PARCEL_RESERVED: [409, "A selected parcel is already awaiting verification in another session."],
  PARCEL_CHANGED: [409, "Selected parcel details changed. Cancel this session and generate a new QR."],
  REQUIREMENTS_MISSING: [409, "Every parcel requires a matching barcode and a collection photo."],
  INVALID_BARCODE: [400, "Provide a tracking number of 1-120 printable characters, or unreadable: true."],
  ATTEMPT_LIMIT: [429, "This parcel has reached the 30-scan limit. Cancel and start a new session."],
  PHOTO_REQUIRED: [400, "Upload one collection photo using the photo field."],
  INVALID_PHOTO: [400, "Upload a valid JPG, JPEG, PNG or WebP photo up to 5 MB."],
  PHOTO_UNAVAILABLE: [409, "A collection photo is unavailable. Replace it before confirming."],
  INVALID_INPUT: [400, "The request contains unsupported fields."],
  PARCEL_NOT_SELECTED: [409, "This parcel isn't in this collection."],
  PARCEL_DIFFERENT_ROOM: [409, 'This parcel is in a different room. Use a separate collection for it.'],
  AMBIGUOUS_BARCODE: [409, "More than one parcel uses this tracking number. Ask the guard to check the courier."],
  REQUEST_NOT_FOUND: [404, "This parcel request is no longer available."],
  REQUESTS_PENDING: [409, "Accept or decline the pending parcel addition before confirming collection."],
  LAST_PARCEL: [409, "Cancel collection to leave without collecting any parcels."],
  PARCEL_ALREADY_SCANNED: [409, "This parcel has already been scanned and cannot be removed. Cancel the collection if you cannot collect it."]
});

export function validCollectionId(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function normalizeBarcode(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "INVALID_BARCODE" };
  if (Object.keys(input).length === 1 && input.unreadable === true) return { scanned: null, unreadable: true };
  if (Object.keys(input).length !== 1 || typeof input.scanned_tracking_number !== "string") return { error: "INVALID_BARCODE" };
  const scanned = input.scanned_tracking_number.trim();
  if (!scanned || scanned.length > 120 || /[\x00-\x1f\x7f]/.test(scanned)) return { error: "INVALID_BARCODE" };
  return { scanned, unreadable: false };
}

export function trackingMatches(scanned, registered) {
  return typeof scanned === "string" && scanned.trim().toLowerCase() === registered.trim().toLowerCase();
}

export function collectionEvidenceSelection(evidence) {
  const started = evidence.filter(item => item.included !== false);
  if (!started.length || started.some(item => item.barcode_status !== 'MATCHED'
    || !trackingMatches(item.scanned_tracking_number, item.registered_tracking_number) || !item.photo_filename)) return { error: 'REQUIREMENTS_MISSING' };
  return { evidence: started };
}

// Same rule as parcel registration photos: a real JPG, PNG or WebP file (checked by its
// content, not its name) up to 5 MB. There is no pixel or structure limit, so any photo
// accepted at registration is also accepted here, including large phone photos.
export async function validateCollectionPhoto(file) {
  if (!file?.buffer || !file.buffer.length || file.buffer.length > COLLECTION_PHOTO_LIMIT) return { error: "INVALID_PHOTO" };
  const buffer = file.buffer;
  const png = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const webp = buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  const mime = png ? "image/png" : jpeg ? "image/jpeg" : webp ? "image/webp" : null;
  if (!mime || file.mimetype !== mime) return { error: "INVALID_PHOTO" };
  return { mime, extension: png ? "png" : webp ? "webp" : "jpg", size: buffer.length,
    digest: crypto.createHash("sha256").update(buffer).digest("hex") };
}
