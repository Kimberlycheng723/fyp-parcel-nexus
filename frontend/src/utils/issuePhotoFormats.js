const extensionsByType = new Map([
  ['image/jpeg', ['jpg', 'jpeg']], ['image/png', ['png']], ['image/webp', ['webp']]
]);

export const PHOTO_FORMATS = 'JPG, JPEG, PNG or WebP';
export const ISSUE_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export function isIssuePhoto(file) {
  return extensionsByType.get(file.type)?.includes(file.name.split('.').pop()?.toLowerCase()) ?? false;
}
