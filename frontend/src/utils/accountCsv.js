import { csvCell, csvMalaysiaDateTime } from './csv.js';

export const STATUS_OPTIONS = [
  { label: "All", value: "" },
  { label: "Active", value: "ACTIVE" },
  { label: "Pending Activation", value: "PENDING_ACTIVATION" },
  { label: "Deactivated", value: "DEACTIVATED" }
];

export const ROLE_LABELS = {
  ADMIN: "Admin",
  GUARD: "Guard",
  RESIDENT: "Resident",
  SUPER_ADMIN: "Super Admin"
};

const name = user => [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim();

export function buildAccountCsv(role, accounts) {
  const resident = role === 'RESIDENT';
  const showRole = !resident && role !== 'GUARD';
  const header = [resident ? 'Unit' : 'Name', 'Email', 'Phone number',
    ...(showRole ? ['Role'] : []), 'Status', 'Date created', 'Created by'];
  const rows = accounts.map(account => {
    const creator = account.created_by_user;
    return [
      resident ? account.unit?.full_unit_code : name(account), account.email, account.phone_number,
      ...(showRole ? [ROLE_LABELS[account.role || role]] : []),
      account.status === 'PENDING_ACTIVATION' ? 'Pending activation' : STATUS_OPTIONS.find(option => option.value === account.status)?.label || account.status,
      csvMalaysiaDateTime(account.created_at),
      creator ? name(creator) || ROLE_LABELS[creator.role] || 'Not available'
        : account.created_by ? 'Unknown user' : 'System'
    ];
  });
  return '\uFEFF' + [header, ...rows].map(row => row.map(value => csvCell(value)).join(',')).join('\r\n');
}
