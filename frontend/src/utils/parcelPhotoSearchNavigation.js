import { navigate } from './navigation.js';

export const PARCEL_PHOTO_SEARCH_PATH = '/parcel-lens';
let pendingPhoto;

export function openParcelPhotoSearch(photo) {
  pendingPhoto = photo;
  navigate(PARCEL_PHOTO_SEARCH_PATH, {
    parcelListReturnTo: window.location.pathname + window.location.search,
    parcelPhotoPending: Boolean(photo),
  });
}

export function takeParcelSearchPhoto() {
  const photo = window.history.state?.parcelPhotoPending ? pendingPhoto : undefined;
  pendingPhoto = undefined;
  return photo;
}
