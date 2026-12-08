export const DEFAULT_CONDOMINIUM_INFORMATION = Object.freeze({ name: 'GEMS Residences', management_email: 'admin@gemsresidences.com' });
let current = DEFAULT_CONDOMINIUM_INFORMATION;

export function setCurrentCondominiumInformation(information) {
  current = { name: information.name, management_email: information.management_email };
  return current;
}

export function condominiumFilenamePrefix() {
  return current.name.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').replace(/\s+/g, ' ').replace(/[.\s]+$/g, '').trim() || 'Parcel Nexus';
}
