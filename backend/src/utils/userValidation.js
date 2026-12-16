import { parsePhoneNumberFromString } from "libphonenumber-js";

export const USER_ROLES = ["SUPER_ADMIN", "ADMIN", "GUARD", "RESIDENT"];
export const USER_STATUSES = ["PENDING_ACTIVATION", "ACTIVE", "DEACTIVATED"];

export function normalizeRequiredString(value) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim();
}

export function normalizeOptionalString(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmedValue = value.trim();
  return trimmedValue === "" ? null : trimmedValue;
}

export function isValidAccountPhone(phone) {
  return parsePhoneNumberFromString(phone, { defaultCountry: "MY", extract: false })?.isPossible() === true;
}

export function normalizeEmail(value) {
  return normalizeRequiredString(value).toLowerCase();
}

export function isValidEmail(email) {
  const [local, domain, extra] = email.split("@");
  return extra === undefined && email.length <= 254 && local.length <= 64
    && /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local)
    && Boolean(domain && domain.includes(".") && domain.split(".").every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)));
}

export function isValidUserRole(role) {
  return USER_ROLES.includes(role);
}

export function isValidUserStatus(status) {
  return USER_STATUSES.includes(status);
}
