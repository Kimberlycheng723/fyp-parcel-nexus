import { getCountries, getCountryCallingCode } from 'react-phone-number-input';
import { splitProfilePhone } from './profilePhone.js';

export function restoreRegistrationPhone(draft) {
  const countries = getCountries();
  const code = draft.deliveryCountryCode || '+60';
  const country = countries.includes(draft.deliveryCountry) && `+${getCountryCallingCode(draft.deliveryCountry)}` === code
    ? draft.deliveryCountry : countries.find(value => `+${getCountryCallingCode(value)}` === code) || 'MY';
  let national = String(draft.deliveryPhoneNumber || '').trim();
  // Older drafts may contain a full international number in the national field.
  if (national.startsWith('+')) {
    while (national.startsWith(code)) national = national.slice(code.length).trim();
    return national.startsWith('+') ? splitProfilePhone(national) : { country, national };
  }
  return { country, national };
}
