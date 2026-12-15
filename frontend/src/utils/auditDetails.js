import { assignmentRoom, auditActorName, auditEntityReference, auditLabel, displayValue, malaysiaAuditDate, malaysiaAuditTime, recordedRoomName } from '../../../backend/shared/auditPresentation.mjs';
import { disputeIssueLabel } from '../../../backend/shared/issueLabels.mjs';

const missing = 'Not recorded';
const isRecorded = value => (typeof value === 'string' && value.trim() !== '') || typeof value === 'number' || typeof value === 'boolean';
const accountName = m => m.account_name || [m.first_name, m.last_name].filter(Boolean).join(' ');
const accountRole = role => ({ SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', GUARD: 'Guard', RESIDENT: 'Resident' })[role];
const dateTime = value => value ? `${malaysiaAuditDate(value, { weekday: 'short' })} \u00b7 ${malaysiaAuditTime(value, { seconds: true })}` : missing;
const date = value => value ? malaysiaAuditDate(value) : 'Not set';
const accountStatus = value => ({ ACTIVE: 'Active', DEACTIVATED: 'Deactivated', PENDING_ACTIVATION: 'Pending activation' })[value] || displayValue(value, 'status');
const availability = value => typeof value === 'boolean' ? (value ? 'In use' : 'Out of use') : displayValue(value);
const issueActions = new Set(['Issue Reported', 'Issue Updated', 'Issue Withdrawn', 'Issue Status Changed', 'Issue Handlers Changed']);
const accountActions = new Set(['Admin Account Created', 'User Account Created', 'User Details Edited', 'Account Created', 'Account Updated', 'Account Activated', 'Account Deactivated', 'Account Reactivated', 'Activation Email Resent', 'Email Change Requested', 'Email Change Link Resent', 'Email Change Cancelled']);
const ownAccountActions = new Set(['Login', 'Login Successful', 'Logout', 'Logged Out', 'Device Signed Out', 'Password Changed', 'Password Reset Completed', 'Email Changed']);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function auditDetailHeader(log) {
  const m = log.metadata || {};
  const action = auditLabel(log.action);
  const role = accountRole(log.actor?.role);
  const name = auditActorName(log.actor);
  const actor = action === 'Login Failed' ? 'Unauthenticated' : role ? `${name} (${role})` : name;
  let record = auditEntityReference(log);
  if (action === 'Login Failed' && !log.entity_id && !/^[a-z0-9]{0,2}\*\*\*@[^@\s]+$/i.test(record)) record = 'Unregistered address';
  if (accountActions.has(action)) {
    const self = log.entity_id && log.entity_id === log.actor?.user_id;
    record = m.account_role === 'RESIDENT' ? m.unit || m.changes?.unit?.after || (self && log.actor.unit) || record
      : accountName(m) || (self && auditActorName(log.actor)) || record;
  }
  if (log.entity_type === 'COLLECTION') record = m.session_id || record;
  // The account acted on itself: show its name (or unit for residents), not its email.
  if (ownAccountActions.has(action) && (!log.entity_id || log.entity_id === log.actor?.user_id)) record = auditActorName(log.actor);
  let href;
  if (uuid.test(log.entity_id || '')) {
    if (log.entity_type === 'PARCEL' && action !== 'Parcel Deleted') href = `/parcels?parcel_id=${encodeURIComponent(log.entity_id)}`;
    if (issueActions.has(action) && action !== 'Issue Withdrawn') href = `/issues?dispute_id=${encodeURIComponent(log.entity_id)}`;
  }
  return { actor, record, href, time: dateTime(log.created_at) };
}

export function auditActionDetailRows(log) {
  const m = log.metadata || {}, changes = m.changes || {}, rows = [];
  const action = auditLabel(log.action);
  const add = (label, value, required = true) => {
    if (isRecorded(value) || required) rows.push({ label, value: isRecorded(value) ? String(value) : missing });
  };
  const list = (label, values) => {
    const items = Array.isArray(values) ? values.filter(value => typeof value === 'string' && value.trim()) : [];
    rows.push(items.length ? { label, items } : { label, value: Array.isArray(values) ? 'None' : missing });
  };
  const format = (value, field) => field === 'issue_type' && value ? disputeIssueLabel(value) : displayValue(value, field);
  const addChange = (label, previous, next) => {
    add(`Previous ${label}`, previous);
    add(`New ${label}`, next);
  };
  const change = (key, label, formatter = value => format(value, key), required = false) => {
    const pair = changes[key];
    const hasPrevious = pair && Object.hasOwn(pair, 'before');
    const hasNext = pair && Object.hasOwn(pair, 'after');
    if (hasPrevious || hasNext || required) addChange(label,
      hasPrevious ? formatter(pair.before, 'before') : undefined,
      hasNext ? formatter(pair.after, 'after') : undefined);
  };
  const changed = fields => Object.entries(fields).forEach(([key, label]) => change(key, label));
  const room = () => assignmentRoom(m, 'parcel_room_name', 'parcel_room_id');
  const device = () => add('Device', typeof m.device === 'string' ? m.device.replace(/\s*\((macOS|Windows|Linux|Android|iOS|iPadOS)\)$/i, ' on $1') : undefined);
  const status = (before, after) => {
    if (changes.status) change('status', 'status', accountStatus);
    else addChange('status', before, after);
  };
  const reason = required => add('Reason', m.reason, required);
  const unit = () => add('Unit', m.unit);
  const changeFlag = (key, label) => { if (changes[key] === true || m[key] === true) add(label, 'Changed'); };

  switch (action) {
    case 'Login': case 'Login Successful': case 'Logout': case 'Logged Out': device(); break;
    case 'Login Failed': add('Reason', m.failure_reason); device(); break;
    case 'Device Signed Out': add('Scope', m.scope); add('Sessions signed out', m.session_count); break;
    case 'Password Changed': add('Method', 'Changed while signed in'); device(); break;
    case 'Password Reset Completed': add('Method', 'Reset using an email link'); device(); break;
    case 'Email Changed': change('email', 'email', undefined, true); add('Requested by', m.requested_by, false); break;
    case 'Email Change Requested':
      change('email', 'email', (value, side) => side === 'after' && isRecorded(value) ? `${value} (Pending verification)` : displayValue(value), true);
      break;
    case 'Email Change Link Resent': add('New email', m.pending_email); break;
    case 'Email Change Cancelled': add('New email', m.pending_email); add('Reason', m.reason, false); break;
    case 'Admin Account Created': add('Account name', accountName(m)); add('Email address', m.email || log.entity_reference); break;
    case 'User Account Created': case 'Account Created':
      if (m.account_role === 'RESIDENT') unit();
      else { add('Account name', accountName(m)); add('Role', accountRole(m.account_role)); }
      break;
    case 'User Details Edited': case 'Account Updated':
      changed({ first_name: 'first name', last_name: 'last name', email: 'email', phone_number: 'phone number', unit: 'unit' }); break;
    case 'Account Activated': status(); break;
    case 'Account Deactivated': status('Active', 'Deactivated'); break;
    case 'Account Reactivated': status('Deactivated', 'Active'); break;
    case 'Activation Email Resent':
      add('Recipient email', m.email || log.entity_reference);
      add('Send outcome', m.delivery_outcome ? (m.delivery_outcome === 'Sent' ? 'Sent' : 'Could not be sent') : undefined);
      break;
    case 'Parcel Registered': unit(); add('Courier', m.courier); add('Parcel room', room()); break;
    case 'Parcel Edited': case 'Parcel Details Edited':
      change('courier', 'courier'); changeFlag('delivery_contact_changed', 'Delivery contact');
      add('Registration photo', ['Photo added', 'Photo replaced'].includes(changes.parcel_photo?.after) ? changes.parcel_photo.after : undefined, false);
      break;
    case 'Tracking Number Changed':
      add('Previous tracking number', changes.tracking_number?.before);
      add('New tracking number', changes.tracking_number?.after);
      unit(); break;
    case 'Parcel Unit Changed':
      change('unit', 'unit', undefined, true); reason(true);
      change('collection_deadline', 'collection deadline', (value, side) =>
        value && side === 'after' ? `${date(value)} (reset)` : date(value));
      break;
    case 'Parcel Room Changed': case 'Parcel Room Assignment Changed':
      addChange('parcel room',
        changes.parcel_room?.before ? recordedRoomName(changes.parcel_room.before) : assignmentRoom(m, 'previous_parcel_room_name', 'previous_parcel_room_id'),
        changes.parcel_room?.after ? recordedRoomName(changes.parcel_room.after) : room());
      reason(true); break;
    case 'Parcel Deleted':
      add('Tracking number', m.tracking_number || log.entity_reference); unit(); add('Last parcel room', room());
      add('Status at deletion', m.status ? format(m.status, 'status') : undefined); break;
    case 'Collection Reversed': case 'Parcel Collection Corrected': {
      status('Collected', 'Pending Collection'); reason(true);
      const previous = m.previous_collection || {};
      const previousUnit = previous.unit || (/^[A-Z0-9]+-\d+-\d+$/i.test(previous.collected_by || '') ? previous.collected_by : undefined);
      add('Previous collection', `${previousUnit || missing} \u00b7 ${dateTime(previous.collected_at)}`);
      break;
    }
    case 'Collection Completed': unit(); add('Parcel room', room()); add('Verifying guard', m.verified_by); list('Parcels collected', m.parcel_tracking_numbers); break;
    case 'Collection Cancelled': case 'Verification Session Cancelled': unit(); add('Parcel room', room()); list('Parcels left uncollected', m.parcel_tracking_numbers); break;
    case 'Barcode Mismatch': unit(); add('Expected tracking number', m.expected_tracking_number); add('Scanned tracking number', m.scanned_tracking_number); break;
    case 'Issue Reported': case 'Dispute Raised': case 'Issue Withdrawn': case 'Dispute Deleted':
      add('Reporting unit', m.unit); add('Issue type', m.issue_type ? disputeIssueLabel(m.issue_type) : undefined);
      if (['Issue Reported', 'Dispute Raised'].includes(action)) add('Linked tracking number', m.tracking_number, false);
      break;
    case 'Issue Updated': case 'Dispute Edited':
      add('Reporting unit', m.unit); changed({ reported_delivery_date: 'reported delivery date', issue_type: 'issue type', tracking_number: 'tracking number', courier: 'courier' });
      changeFlag('summary_updated', 'Summary'); changeFlag('description_updated', 'Description');
      if (['Added', 'Removed', 'Replaced'].includes(changes.attachment_change || m.attachment_change)) add('Evidence', changes.attachment_change || m.attachment_change);
      break;
    case 'Issue Status Changed': {
      add('Reporting unit', m.unit);
      const previous = m.previous_status || changes.status?.before, next = m.new_status || changes.status?.after;
      addChange('status', previous ? format(previous, 'status') : undefined, next ? format(next, 'status') : undefined);
      if (next === 'RESOLVED' || next === 'Closed') add('Outcome', m.closure_outcome === 'Closed with a resolution response' ? undefined : m.closure_outcome);
      break;
    }
    case 'Issue Handlers Changed': add('Reporting unit', m.unit); add('Handler added', m.handler_added || m.assigned_handler, false); add('Handler removed', m.handler_removed, false); break;
    case 'Parcel Room Created': add('Availability', typeof m.is_active === 'boolean' ? availability(m.is_active) : undefined); break;
    case 'Parcel Room Updated':
      changed({ name: 'room name', description: 'description' });
      change('is_active', 'availability', availability);
      if (changes.is_active?.after === false && m.parcels_still_waiting !== 0) add('Parcels still waiting', m.parcels_still_waiting);
      break;
    case 'Parcel Room Status Changed': case 'Parcel Room Activated': case 'Parcel Room Deactivated':
      change('is_active', 'availability', availability, true);
      if (changes.is_active?.after === false && m.parcels_still_waiting !== 0) add('Parcels still waiting', m.parcels_still_waiting);
      break;
    case 'Courier Company Added': add('Company name', m.courier || m.courier_name || log.entity_reference); add('Courier code', m.courier_code, false); break;
    case 'Courier Company Updated': changed({ courier_name: 'company name', courier_code: 'courier code', contact_number: 'contact number', badge_color: 'badge colour', is_active: 'active' }); break;
    case 'Collection Policy Updated':
      change('collection_days', 'collection period', value => isRecorded(value) ? `${value} days` : 'Not set'); change('reminder_days', 'reminder schedule'); break;
    case 'AI Assistant Settings Updated': change('enabled', 'Resident AI Assistant setting', value => displayValue(value, 'enabled'), true); break;
    case 'Condominium Information Updated': changed({ name: 'name', management_email: 'management email' }); break;
    case 'Data Exported':
      add('Dataset', m.dataset); add('Format', m.format); add('Filename', m.filename);
      add('Applied filters', Array.isArray(m.filters) ? m.filters.filter(value => typeof value === 'string').join(' \u00b7 ') || 'None' : undefined);
      if (!(m.dataset === 'Management Summary' && String(m.format).toUpperCase() === 'PDF')) add('Record count', m.record_count);
      break;
  }
  if (action !== 'Login Failed' && !rows.some(row => row.label === 'Reason')) reason(false);
  return rows;
}
