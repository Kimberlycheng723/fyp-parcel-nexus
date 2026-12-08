import { isValidEmail, normalizeEmail } from './userValidation.js';

export function validateCondominiumInformation(input) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const email = normalizeEmail(input?.management_email);
  const fieldErrors = {};
  if (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) fieldErrors.name = 'Enter a condominium name from 1 to 100 characters.';
  if (!isValidEmail(email) || email.length > 254 || /[\x00-\x1f\x7f]/.test(email)) fieldErrors.management_email = 'Enter a valid management email address.';
  if (Object.keys(fieldErrors).length) return { error: 'Check the highlighted fields.', fieldErrors, status: 400 };
  if (!Number.isInteger(input.version) || input.version < 1) return { error: 'Reload the information before saving.', status: 400 };
  return { value: { name, management_email: email, version: input.version } };
}

export function condominiumFilenamePrefix(name) {
  return name.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '-').replace(/\s+/g, ' ').replace(/[.\s]+$/g, '').trim() || 'Parcel Nexus';
}
