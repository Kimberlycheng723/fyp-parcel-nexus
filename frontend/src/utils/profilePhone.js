import { getCountries, getCountryCallingCode, isPossiblePhoneNumber, parsePhoneNumber } from 'react-phone-number-input';

export function splitProfilePhone(value) {
  const text = String(value || '').trim();
  if (!text) return { country: 'MY', national: '' };
  const parsed = parsePhoneNumber(text, 'MY');
  if (!parsed) return { country: 'MY', national: text };
  const country = parsed.country || getCountries().find(code => getCountryCallingCode(code) === parsed.countryCallingCode) || 'MY';
  return { country, national: parsed.nationalNumber };
}

export function profilePhoneNumber(country, national) {
  const text = String(national || '').trim();
  if (!text) return '';
  const parsed = parsePhoneNumber(text, country);
  if (!parsed || parsed.countryCallingCode !== getCountryCallingCode(country) || !isPossiblePhoneNumber(parsed.number)) return null;
  return parsed.number;
}

export function formatProfilePhone(value) {
  return parsePhoneNumber(String(value || ''), 'MY')?.formatInternational() || value || 'Not provided';
}
