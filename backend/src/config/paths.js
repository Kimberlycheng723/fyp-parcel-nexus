import { fileURLToPath } from 'node:url';

// Resolve from the backend directory so local runs and Docker use the same layout.
export const PARCEL_UPLOAD_DIR = fileURLToPath(new URL('../../uploads/parcels', import.meta.url));
export const DISPUTE_UPLOAD_DIR = fileURLToPath(new URL('../../uploads/disputes', import.meta.url));
export const COLLECTION_PHOTO_DIR = fileURLToPath(new URL('../../private-uploads/collections', import.meta.url));
