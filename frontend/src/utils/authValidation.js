import { getPasswordStrength } from "./passwordStrength.js";

export function isValidAccountEmail(email) {
  const [local, domain, extra] = email.split("@");
  return extra === undefined && email.length <= 254 && local.length <= 64
    && /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local)
    && Boolean(domain && domain.includes(".") && domain.split(".").every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)));
}

export function getEmailFieldError(email, typeMismatch = false) {
  if (!email.trim()) return "The Email field is required.";
  return typeMismatch ? "Enter a valid email address." : "";
}

export function getPasswordFieldErrors(password, confirmation) {
  const errors = {};
  if (!password) errors.password = "The New Password field is required.";
  else if (!getPasswordStrength(password).isValid) errors.password = "Your password must meet all four requirements.";
  if (!confirmation) errors.confirm = "The Confirm Password field is required.";
  else if (password !== confirmation) errors.confirm = "Passwords do not match.";
  return errors;
}
