import { DISPUTE_STATUS_LABELS, disputeIssueLabel } from './issueLabels.mjs';

const MYT = 'Asia/Kuala_Lumpur';
const mytDay = new Intl.DateTimeFormat('en-CA', { timeZone: MYT, year: 'numeric', month: '2-digit', day: '2-digit' });
const clockOptions = { timeZone: MYT, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
const mytClock = new Intl.DateTimeFormat('en-GB', clockOptions);
const mytClockWithSeconds = new Intl.DateTimeFormat('en-GB', { ...clockOptions, second: '2-digit' });

export function auditLabel(value) {
  if (!value) return "Not available";
  if (value === "Unit Reassigned") return "Parcel Unit Changed";
  if (value === "AI Assistant Settings Updated") return "Parcy Settings Updated";
  // Stored action names stay as recorded; they are shown with the app's Sign In / Sign Out wording.
  const signInLabels = { "Login": "Signed In", "Login Successful": "Signed In", "Login Failed": "Sign-in Failed", "Logout": "Signed Out", "Logged Out": "Signed Out" };
  if (signInLabels[value]) return signInLabels[value];
  const label = !String(value).includes('_') && value !== String(value).toUpperCase()
    ? String(value)[0].toUpperCase() + String(value).slice(1)
    : String(value).toLowerCase().split('_').map(word => word[0]?.toUpperCase() + word.slice(1)).join(' ');
  return label.replace(/\bDisputes\b/g, 'Issues').replace(/\bDispute\b/g, 'Issue');
}

const ACTION_CATEGORIES = [
  ['Authentication', /^(Login|Log ?out|Logged Out|Device Signed Out|Password|Email Changed)/i],
  ['User Management', /^(Admin Account Created|User |Account (Created|Updated|Activated|Deactivated|Reactivated)|Activation Email|Email Change (Requested|Link Resent|Cancelled))/],
  ['Configuration', /^(Parcel Room (Created|Updated|Status Changed|Activated|Deactivated)|Courier Company|Collection Policy|AI Assistant|Condominium Information)/],
  ['Parcels', /^(Collection Reversed|Parcel (?!Collected\b)|Tracking Number|Unit Reassigned)/],
  ['Collections', /^(Collection |Barcode|Verification Session|Resident Confirmed Collection|Parcel Collected)/],
  ['Issues', /^(Issue |Dispute|Guard Review|Admin Review)/],
  ['Exports', /^Data Exported/]
];

export function auditActionCategory(action) {
  return ACTION_CATEGORIES.find(([, pattern]) => pattern.test(action))?.[0] || 'Other';
}

export function auditActionGroups(actions, search = '') {
  const query = search.trim().toLowerCase();
  const groups = new Map([...ACTION_CATEGORIES.map(([name]) => [name, []]), ['Other', []]]);
  for (const action of actions) {
    if (auditLabel(action).toLowerCase().includes(query)) groups.get(auditActionCategory(action)).push(action);
  }
  return [...groups].filter(([, items]) => items.length);
}

export function auditActorName(actor) {
  if (actor?.role === 'RESIDENT') return actor.unit || 'Unit not recorded';
  return actor?.name || actor?.email || 'Not available';
}

export function malaysiaAuditDate(value, options = {}) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: MYT, day: "2-digit", month: "short", year: "numeric", ...options
  }).format(date);
}

export function auditDayKey(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "unknown";
  return mytDay.format(date);
}

export function malaysiaAuditTime(value, { seconds = false } = {}) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Not available";
  return (seconds ? mytClockWithSeconds : mytClock).format(date);
}

export function displayValue(value, key) {
  if (value === null || value === undefined || value === "") return "Not set";
  if (key === "enabled" && typeof value === "boolean") return value ? "Enabled" : "Disabled";
  if (key === "reminder_days" && Array.isArray(value)) {
    return value.map((day, index) => `Reminder ${index + 1}: ${Number.isInteger(day) ? `${day} days overdue` : 'Off'}`).join('; ');
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (!["string", "number"].includes(typeof value)) return "Not available";
  if (key === "collection_deadline") return malaysiaAuditDate(value, { hour: "2-digit", minute: "2-digit" });
  if (key === "status" && value === "PENDING_COLLECTION") return "Pending Collection";
  if (key === "status" && value === "COLLECTED") return "Collected";
  if (["status", "previous_status", "new_status"].includes(key)) {
    if (Object.hasOwn(DISPUTE_STATUS_LABELS, value)) return DISPUTE_STATUS_LABELS[value];
  }
  return String(value);
}

export const ROOM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function recordedRoomName(value) {
  return typeof value === "string" && value.trim() && !ROOM_UUID.test(value.trim()) ? value : "Room name not recorded";
}

export function assignmentRoom(metadata, nameKey, idKey) {
  if (typeof metadata[nameKey] === "string" && metadata[nameKey].trim()) return recordedRoomName(metadata[nameKey]);
  if (metadata[idKey] === null || (metadata[nameKey] === null && !metadata[idKey])) return "Not Assigned";
  return "Room name not recorded";
}

export function auditEntityReference(log) {
  if (log.entity_reference === 'Resident AI Assistant') return 'Parcy';
  if (log.entity_type !== "PARCEL_ROOM") return log.entity_reference || log.entity_id || "Not available";
  const reference = recordedRoomName(log.entity_reference);
  return reference !== "Room name not recorded" ? reference : recordedRoomName(log.metadata?.name);
}

const summaryText = value => typeof value === 'string' ? value.trim() : '';
const parts = (separator, ...values) => values.map(summaryText).filter(Boolean).join(separator);
const withDetail = (text, prefix, detail) => detail ? `${text}${prefix}${detail}` : text;
const forRecord = (text, record) => withDetail(text, ' for ', record);
const parenthetical = (text, detail) => detail ? `${text} (${detail})` : text;
const summaryCount = (value, word) => Number.isSafeInteger(value) && value >= 0 ? `${value} ${word}${value === 1 ? '' : 's'}` : '';
const summaryTransition = (before, after) => [before, after].every(summaryText) && before !== after ? `${before} \u2192 ${after}` : '';
const changeSummary = (label, transition, record) => transition ? forRecord(`${label}: ${transition}`, record) : record;
const changedFields = (changes, labels) => {
  const fields = [...new Set(Object.keys(labels).filter(key => Object.hasOwn(changes, key)).map(key => labels[key]))];
  const text = new Intl.ListFormat('en-GB').format(fields);
  return text ? `${text[0].toUpperCase()}${text.slice(1)} updated` : '';
};

export function auditSummary(log) {
  const m = log.metadata || {};
  const changes = m.changes || {};
  const reference = auditEntityReference(log);
  const unit = summaryText(m.unit);
  const tracking = summaryText(m.tracking_number) || reference;
  const issue = summaryText(m.dispute_reference) || reference;
  const room = summaryText(m.parcel_room_name) && !ROOM_UUID.test(m.parcel_room_name.trim()) ? m.parcel_room_name : '';
  const issueType = m.issue_type ? disputeIssueLabel(m.issue_type) : '';
  const role = summaryText(m.account_role) || (log.action === 'Account Activated' ? log.actor?.role : '');
  const selfActivation = log.action === 'Account Activated' && log.actor?.user_id && log.actor.user_id === log.entity_id;
  const accountName = summaryText(m.account_name) || [m.first_name, m.last_name].map(summaryText).filter(Boolean).join(' ');
  const accountUnit = unit || summaryText(changes.unit?.after) || (selfActivation ? summaryText(log.actor?.unit) : '');
  const person = accountName || (selfActivation && role !== 'RESIDENT' ? log.actor.name : '') || reference;
  const accountSubject = role === 'RESIDENT' ? accountUnit || 'Unit not recorded' : person;
  const account = parenthetical(accountSubject, role && auditLabel(role));
  const change = (field, format = summaryText) => summaryTransition(format(changes[field]?.before), format(changes[field]?.after));
  const status = value => summaryText(value) ? displayValue(value, 'status') : '';
  const accountStatus = value => summaryText(value) ? auditLabel(value) : '';
  const parcels = summaryCount(m.parcel_count, 'parcel');
  const availability = value => typeof value === 'boolean' ? (value ? 'In use' : 'Out of use') : '';
  const device = m.device === 'Unknown browser' ? '' : summaryText(m.device).replace(/^(.+?) on (.+)$/, '$1 ($2)');

  switch (log.action) {
    case 'Login':
    case 'Login Successful':
      return withDetail('Signed in', ' on ', device);
    case 'Logout':
    case 'Logged Out':
      return withDetail('Signed out', ' on ', device);
    case 'Login Failed':
      return forRecord(summaryText(m.failure_reason) || 'Sign-in rejected', reference);
    case 'Device Signed Out': {
      const scope = summaryText(m.scope);
      return parenthetical(withDetail('Signed out', ' of ', scope.toLowerCase()), summaryCount(m.session_count, 'session'));
    }
    case 'Password Changed': return 'Password changed while signed in';
    case 'Password Reset Completed': return 'Password reset using an email link';
    case 'Email Changed': return 'Email updated';
    case 'Email Change Requested': return forRecord('Email change requested', account);
    case 'Email Change Link Resent': return forRecord(`Verification link sent again to ${summaryText(m.pending_email) || 'the new email'}`, account);
    case 'Email Change Cancelled': return forRecord(`Pending email change cancelled${summaryText(m.pending_email) ? ` (${summaryText(m.pending_email)})` : ''}`, account);
    case 'Account Created':
    case 'Admin Account Created':
    case 'User Account Created':
      return `New ${role ? `${auditLabel(role)} account` : 'account'}: ${accountSubject}`;
    case 'Account Activated':
      return `Account activated by ${account}`;
    case 'Account Updated':
    case 'User Details Edited':
      return forRecord(changedFields(changes, { first_name: 'Name', last_name: 'Name', email: 'email', phone_number: 'phone', unit: 'unit' }) || 'Account details updated', account);
    case 'Account Deactivated':
    case 'Account Reactivated':
      return changeSummary('Status', change('status', accountStatus), account);
    case 'Activation Email Resent': {
      const outcome = summaryText(m.delivery_outcome);
      if (outcome === 'Sent') return `Activation email sent to ${account}`;
      if (outcome === 'Failed') return forRecord('Activation email failed', account);
      if (outcome === 'Not sent (skipped)') return forRecord('Activation email not sent', account);
      return forRecord('Activation email resend requested', account);
    }
    case 'Parcel Registered':
      return withDetail(forRecord(`${tracking} registered`, unit), ' in ', room);
    case 'Parcel Details Edited':
    case 'Parcel Edited': {
      const courier = change('courier');
      const photo = ['Photo added', 'Photo replaced'].includes(changes.parcel_photo?.after) ? changes.parcel_photo.after : '';
      const [first, ...rest] = [courier && `Courier: ${courier}`, photo, changes.delivery_contact_changed === true && 'Delivery contact updated'].filter(Boolean);
      return first ? parts('; ', forRecord(first, tracking), ...rest) : tracking;
    }
    case 'Tracking Number Changed': {
      const number = change('tracking_number');
      return forRecord(number ? `Tracking number: ${number}` : tracking, unit);
    }
    case 'Unit Reassigned':
      return changeSummary('Unit', change('unit'), tracking);
    case 'Parcel Room Assignment Changed':
    case 'Parcel Room Changed': {
      const from = assignmentRoom(m, 'previous_parcel_room_name', 'previous_parcel_room_id');
      const to = assignmentRoom(m, 'parcel_room_name', 'parcel_room_id');
      const rooms = from !== 'Room name not recorded' && to !== 'Room name not recorded' && summaryTransition(from, to);
      return changeSummary('Room', rooms, tracking);
    }
    case 'Parcel Deleted':
      return withDetail(`${forRecord(tracking, unit)} deleted`, ' from ', room);
    case 'Collection Completed':
      return parenthetical(forRecord(parcels ? `${parcels} collected` : 'Collection completed', unit),
        summaryText(m.verified_by) ? `verified by ${m.verified_by}` : '');
    case 'Collection Cancelled':
      return parcels && m.parcels_uncollected ? forRecord(`${parcels} left uncollected`, unit)
        : parenthetical(forRecord('Collection cancelled', unit), parcels);
    case 'Collection Reversed':
    case 'Parcel Collection Corrected':
      return changeSummary('Status', change('status', status), tracking);
    case 'Barcode Mismatch': {
      const scanned = summaryText(m.scanned_tracking_number);
      const expected = summaryText(m.expected_tracking_number);
      return forRecord(scanned ? withDetail(`Scanned ${scanned}`, ' instead of ', expected)
        : expected ? `Expected ${expected}` : 'Barcode did not match', unit);
    }
    case 'Issue Reported': {
      return forRecord(`${issueType || 'Issue'} reported`, parenthetical(issue, unit));
    }
    case 'Issue Updated':
      return forRecord(changedFields(changes, { issue_type: 'Issue type', reported_delivery_date: 'delivery date', tracking_number: 'tracking number', courier: 'courier', description_updated: 'description', summary_updated: 'summary', attachment_change: 'evidence' }) || 'Issue details updated', issue);
    case 'Issue Withdrawn':
      return withDetail(`${issue} withdrawn`, ' by ', unit);
    case 'Issue Status Changed':
      return changeSummary('Status', summaryTransition(status(m.previous_status), status(m.new_status)), issue);
    case 'Issue Handlers Changed': {
      const handlers = parts('; ',
        summaryText(m.handler_added) && `${m.handler_added} ${m.collaboration_event === 'ASSIGN' ? 'assigned' : 'added'} as handler`,
        summaryText(m.handler_removed) && `${m.handler_removed} removed as handler`);
      return handlers ? forRecord(handlers, issue) : issue;
    }
    case 'Parcel Room Created':
      return `New parcel room: ${reference}`;
    case 'Parcel Room Updated': {
      const name = change('name', value => value && !ROOM_UUID.test(value) ? summaryText(value) : '');
      const states = change('is_active', availability);
      return parts('; ', name && `Name: ${name}`, Object.hasOwn(changes, 'description') && forRecord('Description updated', name ? '' : reference),
        states && (name ? `Status: ${states}` : forRecord(`Status: ${states}`, reference))) || reference;
    }
    case 'Parcel Room Status Changed':
      return changeSummary('Status', change('is_active', availability), reference);
    case 'Courier Company Added':
      return `New courier company: ${reference}`;
    case 'Courier Company Updated':
      return forRecord(changedFields(changes, { courier: 'Name', courier_name: 'Name', courier_code: 'courier code', contact_number: 'contact number', badge_color: 'badge colour' }) || 'Courier details updated', reference);
    case 'Collection Policy Updated': {
      const period = change('collection_days', value => Number.isInteger(value) ? String(value) : '');
      const reminderChanged = Object.hasOwn(changes, 'reminder_days');
      return period ? parenthetical(`Collection period: ${period} days`, reminderChanged ? 'reminder schedule updated' : '')
        : reminderChanged ? 'Reminder schedule updated' : reference;
    }
    case 'AI Assistant Settings Updated':
      return changeSummary('Status', change('enabled', value => typeof value === 'boolean' ? displayValue(value, 'enabled') : ''), 'Parcy');
    case 'Condominium Information Updated': {
      const name = change('name');
      const emailChanged = Object.hasOwn(changes, 'management_email');
      return name ? parenthetical(`Name: ${name}`, emailChanged ? 'management email updated' : '')
        : emailChanged ? 'Management email updated' : reference;
    }
    case 'Data Exported':
      return parenthetical(withDetail(`${summaryText(m.dataset) || reference} exported`, ' as ', summaryText(m.format)), summaryCount(m.record_count, 'record'));
    default:
      return reference;
  }
}
