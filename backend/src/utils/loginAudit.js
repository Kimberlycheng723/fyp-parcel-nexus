export function maskedLoginEmail(email) {
  const match = /^([^@\s]+)@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(email.trim());
  if (!match || match[2].length > 253) return 'Unregistered address';
  const prefix = match[1].length > 2 ? match[1].match(/^[a-z0-9]{1,2}/i)?.[0] || '' : '';
  return `${prefix}***@${match[2].toLowerCase()}`;
}

export function loginAuditTarget(user, email) {
  if (!user) return { reference: maskedLoginEmail(email), metadata: {} };
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.unit_full_code || 'Account';
  const role = { SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', GUARD: 'Guard', RESIDENT: 'Resident' }[user.role];
  return { reference: `${name} (${role})`, metadata: { account_role: user.role } };
}
