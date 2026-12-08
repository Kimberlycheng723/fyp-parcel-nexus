import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { pool } from '../src/db/pool.js';

const DAY = 86400000;
const OPEN = 8 * 60, CLOSE = 21 * 60;
const OPERATIONAL_TYPES = ['PARCEL', 'DISPUTE', 'ISSUE', 'COLLECTION', 'INVESTIGATION', 'PARCEL_RETURN'];
const PRESERVED_TYPES = ['USER_ACCOUNT', 'AUTH_SESSION', 'PARCEL_ROOM', 'COURIER', 'COURIER_COMPANY', 'SYSTEM', 'SYSTEM_CONFIG', 'SYSTEM_CONFIGURATION', 'CONFIGURATION', 'NOTIFICATION_PREFERENCE'];
const OPERATIONAL_NOTIFICATIONS = ['PARCEL_ARRIVAL', 'PARCEL_OVERDUE', 'DISPUTE_UPDATED', 'PARCEL_COMMUNITY_ALERT', 'PARCEL_UNIT_CHANGED', 'PARCEL_ROOM_CHANGED'];
const TABLES = ['parcel_returns', 'parcel_investigation_notes', 'parcel_investigation_status_history', 'parcel_investigations',
  'collection_parcel_requests', 'collection_verification_reservations', 'collection_barcode_attempts',
  'collection_verification_evidence', 'collection_verification_sessions', 'parcel_collection_items', 'parcel_collections',
  'dispute_message_reads', 'dispute_message_mentions', 'dispute_messages', 'dispute_evidence',
  'dispute_status_history', 'dispute_collaborators', 'disputes', 'parcels', 'issue_drafts', 'parcel_registration_drafts'];
const IMMUTABLE_TABLES = ['parcel_returns', 'parcel_investigation_notes', 'parcel_investigation_status_history',
  'parcel_investigations', 'collection_barcode_attempts', 'collection_verification_evidence', 'collection_verification_sessions'];
const PROTECTED_TABLES = ['users', 'units', 'courier_companies', 'parcel_rooms', 'account_activation_tokens', 'password_reset_tokens',
  'auth_sessions', 'recognized_browsers', 'push_subscriptions', 'notification_preferences'];
const identifier = name => '"' + name.replaceAll('"', '""') + '"';
const iso = time => new Date(time).toISOString();
const localDate = time => new Date(Number(time) + 8 * 3600000).toISOString().slice(0, 10);
const localMinutes = time => { const d = new Date(Number(time) + 8 * 3600000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const at = (date, minutes) => Date.parse(date + 'T00:00:00+08:00') + minutes * 60000;
const nextDate = (date, days = 1) => localDate(at(date, 0) + days * DAY);

export function demoTrackingNumber(courierName, date, sequence) {
  const dateCode = date.replaceAll('-', '').slice(2), suffix = String(sequence).padStart(6, '0');
  if (/shopee/i.test(courierName)) return 'SPXMY' + dateCode + suffix;
  if (/ninja/i.test(courierName)) return 'NVMY' + dateCode + suffix;
  if (/grab/i.test(courierName)) return 'GRB' + dateCode + suffix;
  if (/dhl/i.test(courierName)) return dateCode + String(sequence).padStart(4, '0');
  return dateCode + suffix;
}

export function businessTime(time) {
  const minute = localMinutes(time), date = localDate(time);
  if (minute < OPEN) return at(date, OPEN);
  if (minute >= CLOSE) return at(nextDate(date), OPEN) + (minute - CLOSE) * 60000;
  return time;
}
export function addWorkingMinutes(time, minutes) {
  let current = businessTime(time), remaining = minutes;
  while (remaining >= CLOSE - localMinutes(current)) {
    remaining -= CLOSE - localMinutes(current);
    current = at(nextDate(localDate(current)), OPEN);
  }
  return current + remaining * 60000;
}
function randomSource(seed = 20261029) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
}
function fingerprint(rows) {
  const canonical = rows.map(row => JSON.stringify(row)).sort().join('\n');
  return { count: rows.length, sha256: createHash('sha256').update(canonical).digest('hex') };
}
async function protectedSnapshot(db) {
  const result = {};
  for (const table of PROTECTED_TABLES) result[table] = fingerprint((await db.query(`SELECT to_jsonb(t) AS row FROM ${identifier(table)} t`)).rows);
  result.audit_logs = fingerprint((await db.query('SELECT to_jsonb(t) AS row FROM audit_logs t WHERE NOT(entity_type=ANY($1))', [OPERATIONAL_TYPES])).rows);
  result.notifications = fingerprint((await db.query(`SELECT to_jsonb(t) AS row FROM notifications t
    WHERE related_parcel_id IS NULL AND related_dispute_id IS NULL AND NOT(type=ANY($1))`, [OPERATIONAL_NOTIFICATIONS])).rows);
  return result;
}

export function generateData({ residents, guards, admins, rooms, couriers, endDate, photos = [] }) {
  const random = randomSource(), pick = list => list[Math.floor(random() * list.length)];
  const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
  const rows = Object.fromEntries([...TABLES, 'audit_logs', 'notifications'].map(table => [table, []]));
  const cutoff = at(endDate, CLOSE - 1), tag = 'reporting-demo-2026-mar-oct';
  const actorName = user => [user.first_name, user.last_name].filter(Boolean).join(' ') || user.full_unit_code || 'System';
  const stamp = (table, row) => rows[table].push(row);
  function audit(parcel, action, user, time, extra = {}, entityType = 'PARCEL', entityId = parcel.parcel_id) {
    stamp('audit_logs', { audit_log_id: randomUUID(), actor_user_id: user?.user_id || null, actor_role: user?.role || 'SYSTEM',
      action, entity_type: entityType, entity_id: entityId, entity_reference: parcel.tracking_number || parcel.dispute_reference,
      description: action + (user ? ' by ' + actorName(user) : ' automatically') + '.',
      metadata: { demo: true, dataset: tag, unit: parcel.unit_code || parcel.reporter_unit_reference, ...extra }, created_at: iso(time) });
  }
  function notify(resident, type, title, message, time, parcel = null, issue = null, deduplicationKey = null) {
    const read = time < cutoff - 2 * DAY || random() < .7;
    stamp('notifications', { notification_id: randomUUID(), recipient_user_id: resident.user_id, type,
      title: '[Demo] ' + title, message, related_parcel_id: parcel?.parcel_id || null, related_dispute_id: issue?.dispute_id || null,
      deduplication_key: deduplicationKey || tag + ':' + randomUUID(), is_read: read, read_at: read ? iso(addWorkingMinutes(time, 3)) : null, created_at: iso(time) });
  }
  const weightedCourier = () => {
    const weighted = couriers.flatMap(courier => Array.from({ length: /shopee/i.test(courier.courier_name) ? 7 : /flash/i.test(courier.courier_name) ? 4 : 2 }, () => courier));
    return pick(weighted);
  };
  function collect(parcel, resident, guard, time, corrected = false) {
    const collectionId = randomUUID(), sessionId = randomUUID(), evidenceId = randomUUID();
    const start = time - 5 * 60000;
    stamp('parcel_collections', { collection_id: collectionId, resident_id: resident.user_id, verified_by: guard.user_id,
      qr_token_hash: createHash('sha256').update(randomUUID()).digest('hex'), qr_expiry: iso(time + 10 * 60000),
      collection_status: 'USED', generated_at: iso(start), collected_at: iso(time), created_at: iso(start), updated_at: iso(time) });
    stamp('parcel_collection_items', { collection_item_id: randomUUID(), collection_id: collectionId, parcel_id: parcel.parcel_id, created_at: iso(start) });
    stamp('collection_verification_sessions', { session_id: sessionId, collection_id: collectionId, resident_id: resident.user_id,
      unit_id: resident.unit_id, unit_reference: resident.full_unit_code, guard_id: guard.user_id, status: 'COMPLETED',
      created_at: iso(start), expires_at: iso(time + 10 * 60000), confirmed_at: iso(time - 60000), completed_at: iso(time), cancelled_at: null });
    stamp('collection_verification_evidence', { evidence_id: evidenceId, session_id: sessionId, parcel_id: parcel.parcel_id,
      registered_tracking_number: parcel.tracking_number, courier_name: parcel.courier_name, parcel_room_name: parcel.room_name,
      scanned_tracking_number: parcel.tracking_number, barcode_status: 'MATCHED', attempt_count: 1,
      verified_at: iso(time - 2 * 60000), created_at: iso(start), updated_at: iso(time), included: true,
      photo_filename: parcel.demo_photo?.filename || null, photo_mime_type: parcel.demo_photo?.mime || null,
      photo_size: parcel.demo_photo?.size || null, photo_sha256: parcel.demo_photo?.sha256 || null,
      photo_uploaded_at: parcel.demo_photo ? iso(time - 60000) : null });
    stamp('collection_barcode_attempts', { attempt_id: randomUUID(), evidence_id: evidenceId, actor_user_id: guard.user_id,
      scanned_tracking_number: parcel.tracking_number, result: 'MATCHED', created_at: iso(time - 2 * 60000) });
    audit(parcel, 'Parcel Collected', resident, time, { guard_id: guard.user_id, collection_id: collectionId, session_id: sessionId, historical_demo: true });
    if (corrected) return { collection_id: collectionId, collected_at: iso(time), collected_by: actorName(resident), verified_by_name: actorName(guard),
      photo_filename: parcel.demo_photo?.filename || null, photo_mime_type: parcel.demo_photo?.mime || null,
      photo_uploaded_at: parcel.demo_photo ? iso(time - 60000) : null };
    return null;
  }
  let sequence = 0;
  const parcelCounts = new Map();
  for (const [index, monthlyCount] of [24, 27, 31, 34, 37, 41, 46, 60].entries()) {
    const month = String(index + 3).padStart(2, '0'), available = [];
    for (let date = '2026-' + month + '-01'; date <= endDate && date.slice(5, 7) === month; date = nextDate(date)) {
      const weekday = new Date(at(date, 12 * 60)).getUTCDay();
      available.push(...Array.from({ length: [1, 5].includes(weekday) ? 3 : weekday === 0 ? 1 : 2 }, () => date));
    }
    for (let count = 0; count < monthlyCount; count++) {
      const date = pick(available);
      parcelCounts.set(date, (parcelCounts.get(date) || 0) + 1);
    }
  }
  for (let date = '2026-03-01'; date <= endDate; date = nextDate(date)) {
    const month = Number(date.slice(5, 7)), count = parcelCounts.get(date) || 0;
    for (let index = 0; index < count; index++) {
      sequence++;
      const resident = pick(residents), guard = pick(guards), room = random() < .62 ? rooms[0] : pick(rooms), courier = weightedCourier();
      const created = at(date, pick([540, 570, 600, 615, 660, 720, 780, 840, 900, 960, 1020]) + integer(0, 29));
      const deadline = created + 7 * DAY, age = (cutoff - created) / DAY;
      const lateBacklog = random() < (month < 9 ? .05 : .12);
      const waitRoll = random(), waitingDays = waitRoll < .47 ? 0 : waitRoll < .73 ? 1 : waitRoll < .87 ? integer(2, 3) : waitRoll < .96 ? integer(4, 7) : integer(8, 21);
      let collected = at(nextDate(date, waitingDays), pick([660, 780, 990, 1050, 1080, 1110, 1140, 1170, 1200]) + integer(0, 24));
      if (collected <= created + 10 * 60000) collected = addWorkingMinutes(created, integer(25, 100));
      if (lateBacklog || collected > cutoff || age < 0) collected = null;
      const removed = sequence % 173 === 0 && age > 4;
      const deletedAt = removed ? addWorkingMinutes(created, 90) : null;
      if (removed) collected = null;
      const photo = photos.length ? photos[(sequence - 1) % photos.length] : null;
      const parcel = { parcel_id: randomUUID(), tracking_number: demoTrackingNumber(courier.courier_name, date, sequence),
        courier_id: courier.courier_id, unit_id: resident.unit_id, resident_user_id: resident.user_id, registered_by: guard.user_id,
        delivery_person_contact: '+601100000' + String(sequence % 10000).padStart(4, '0'), parcel_photo_url: photo?.registration_url || null,
        status: collected ? 'COLLECTED' : 'PENDING_COLLECTION', collection_deadline: iso(deadline), collected_at: collected ? iso(collected) : null,
        created_at: iso(created), updated_at: iso(deletedAt || collected || created), deleted_at: deletedAt ? iso(deletedAt) : null,
        deleted_by: removed ? admins[0].user_id : null, parcel_room_id: room.id, collection_version: collected ? 1 : 0 };
      const context = { ...parcel, courier_name: courier.courier_name, room_name: room.name, unit_code: resident.full_unit_code, demo_photo: photo };
      stamp('parcels', parcel);
      audit(context, 'Parcel Registered', guard, created, { registration_photo: { photo: parcel.parcel_photo_url }, historical_demo: true });
      notify(resident, 'PARCEL_ARRIVAL', 'Parcel registered', 'A sample parcel is ready for collection at ' + room.name + '.', created, parcel);
      if (removed) audit(context, 'Parcel Deleted', admins[0], deletedAt, { reason: 'Duplicate registration discovered during sample-data review.' });
      if (!removed && sequence % 59 === 0 && age > 2) {
        const changed = addWorkingMinutes(created, 40), before = couriers.find(item => item.courier_id !== parcel.courier_id);
        audit(context, 'Parcel Edited', guard, changed, { changes: { courier: { before: before.courier_name, after: courier.courier_name } } });
        parcel.updated_at = iso(Math.max(changed, collected || created));
      }
      if (!removed && sequence % 71 === 0 && age > 2) {
        const changed = addWorkingMinutes(created, 50), before = rooms.find(item => item.id !== room.id) || room;
        audit(context, 'Parcel Edited', guard, changed, { changes: { parcel_room: { before: before.name, after: room.name } }, room_change_reason: 'Moved to the correct storage area after checking the delivery label.' });
        notify(resident, 'PARCEL_ROOM_CHANGED', 'Parcel room changed', 'Your sample parcel was moved from ' + before.name + ' to ' + room.name + '.', changed, parcel);
      }
      if (!removed && sequence % 83 === 0 && age > 10 && (!collected || collected > addWorkingMinutes(created, 80))) {
        const changed = addWorkingMinutes(created, 70), oldResident = residents.find(item => item.user_id !== resident.user_id);
        // The original registration predates reassignment; ownership and deadline represent the final state.
        parcel.collection_deadline = iso(changed + 7 * DAY);
        audit(context, 'Parcel Edited', guard, changed, { changes: { unit: { before: oldResident.full_unit_code, after: resident.full_unit_code },
          collection_deadline: { before: iso(deadline), after: parcel.collection_deadline } }, reason: 'Incorrect unit provided by the delivery person.' });
        for (const recipient of [oldResident, resident]) notify(recipient, 'PARCEL_UNIT_CHANGED', 'Parcel unit reassigned', 'Sample parcel reassigned from ' + oldResident.full_unit_code + ' to ' + resident.full_unit_code + '.', changed, parcel);
      }
      if (!removed && sequence % 127 === 0 && age > 3) {
        const reversedAt = addWorkingMinutes(created, 95), original = collect(context, resident, guard, addWorkingMinutes(created, 80), true);
        audit(context, 'Parcel Collection Corrected', admins[0], reversedAt, { reason: 'Collection was confirmed against the wrong sample parcel.', previous_collection: original,
          changes: { status: { before: 'COLLECTED', after: 'PENDING_COLLECTION' } } });
        parcel.collection_version += 1;
        if (collected && collected <= reversedAt) { collected = addWorkingMinutes(reversedAt, 60); parcel.collected_at = iso(collected); }
        parcel.updated_at = iso(Math.max(reversedAt, collected || created));
      }
      if (collected) collect(context, resident, pick(guards), collected);
      const finalDeadline = Date.parse(parcel.collection_deadline);
      if (finalDeadline < (deletedAt || collected || cutoff)) {
        audit(context, 'Parcel Overdue', null, finalDeadline);
        const reminder = addWorkingMinutes(finalDeadline, 20);
        if (reminder < (deletedAt || collected || cutoff)) {
          // Match the scheduler's key so existing overdue demos do not produce real outbound reminders.
          const key = !collected ? 'parcel-overdue:' + parcel.parcel_id + ':' + finalDeadline : null;
          notify(resident, 'PARCEL_OVERDUE', 'Overdue reminder', 'This sample parcel is past its collection deadline. No email was sent by the demo generator.', reminder, parcel, null, key);
          // Pending parcels get their timeline reminder from the notification; avoid a duplicate audit fallback.
          if (collected) audit(context, 'Parcel Reminder Sent', null, reminder, { channel: 'In-app demo; no email sent' });
        }
      }
    }
  }
  const types = ['MISSING_PARCEL', 'INCORRECT_PARCEL_DETAILS', 'INCORRECT_COLLECTION_STATUS', 'PARCEL_NOT_IN_SYSTEM', 'OTHER'];
  const descriptions = ['My parcel could not be located in the assigned parcel room. Please help check the storage area.',
    'The parcel label appears to belong to a different unit. Please check the assignment.',
    'The parcel is marked collected, but the resident has not received it. Please review collection records.',
    'A delivery was reported by the courier, but the parcel is not listed in the system.',
    'The parcel room access reader was not responding during collection. Please help investigate.'];
  const statuses = ['OPEN', 'IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN', 'RESOLVED'];
  let issueNumber = 0;
  for (let month = 3; month <= 10; month++) {
    const count = [2, 2, 3, 3, 3, 3, 4, 10][month - 3];
    for (let index = 0; index < count; index++) {
      issueNumber++;
      const monthText = String(month).padStart(2, '0');
      const candidates = rows.parcels.filter(parcel => !parcel.deleted_at && parcel.created_at.slice(0, 7) === '2026-' + monthText && localDate(Date.parse(parcel.created_at)) <= endDate);
      const parcel = pick(candidates), resident = residents.find(item => item.user_id === parcel.resident_user_id), guard = pick(guards), admin = pick(admins);
      const typeIndex = issueNumber % 5, noParcel = typeIndex === 3 || (typeIndex === 4 && index % 2 === 0);
      const created = addWorkingMinutes(Date.parse(parcel.created_at), 30);
      if (created > cutoff) continue;
      let target = month < 10 ? (index % 13 === 0 ? 1 + index % 3 : 4) : Math.min(index % 6, 4);
      const times = [created];
      for (let step = 1; step <= target; step++) times.push(addWorkingMinutes(times.at(-1), step === 4 ? integer(60, 2200) : integer(25, 180)));
      while (times.at(-1) > cutoff) { times.pop(); target--; }
      const issue = { dispute_id: randomUUID(), dispute_reference: 'ISS-' + String(300000 + issueNumber), parcel_id: noParcel ? null : parcel.parcel_id,
        resident_user_id: resident.user_id, issue_type: types[typeIndex], description: descriptions[typeIndex], summary: typeIndex === 4 ? 'Parcel room access issue' : null,
        status: statuses[target], assigned_staff_user_id: target >= 3 ? admin.user_id : target >= 1 ? guard.user_id : null,
        primary_handler_user_id: target >= 1 ? guard.user_id : null, investigation_admin_user_id: target >= 3 ? admin.user_id : null,
        guard_response: target >= 2 ? 'Checked the parcel register and storage shelves; admin investigation is required.' : null,
        admin_resolution_notes: target === 4 ? 'Records and storage checks completed. The resident has been informed of the outcome.' : null,
        resolved_at: target === 4 ? iso(times[4]) : null, resolved_by_user_id: target === 4 ? admin.user_id : null,
        created_at: iso(created), updated_at: iso(times.at(-1)), deleted_at: null,
        reported_tracking_number: parcel.tracking_number, reported_courier_name: couriers.find(item => item.courier_id === parcel.courier_id).courier_name,
        reported_delivery_date: localDate(Date.parse(parcel.created_at)), reporter_unit_id: resident.unit_id, reporter_unit_reference: resident.full_unit_code,
        reporter_unit_source: 'ACCOUNT_AT_REPORT' };
      stamp('disputes', issue);
      audit(issue, 'Dispute Raised', resident, created, { issue_type: issue.issue_type }, 'DISPUTE', issue.dispute_id);
      const actionTitles = ['Issue reported by resident.', 'Guard started review.', 'Guard escalated issue to Admin.', 'Admin started investigation.', 'Issue closed after investigation.'];
      const auditTitles = ['Dispute Raised', 'Guard Review Started', 'Dispute Escalated', 'Admin Review Started', 'Dispute Resolved'];
      for (let step = 0; step <= target; step++) {
        const actor = step === 0 ? resident : step < 3 ? guard : admin;
        stamp('dispute_status_history', { history_id: randomUUID(), dispute_id: issue.dispute_id, previous_status: step ? statuses[step - 1] : null,
          new_status: statuses[step], actor_user_id: actor.user_id, note: actionTitles[step], created_at: iso(times[step]), action: step ? 'STATUS_CHANGED' : 'CREATED', subject_user_id: null, reason: null });
        if (step) audit(issue, auditTitles[step], actor, times[step], { previous_status: statuses[step - 1], new_status: statuses[step] }, 'DISPUTE', issue.dispute_id);
      }
      const handler = (user, inviter, time) => stamp('dispute_collaborators', { dispute_id: issue.dispute_id, user_id: user.user_id,
        invited_by_user_id: inviter.user_id, invited_at: iso(time), joined_at: iso(time), ended_at: null, ended_action: null });
      if (target >= 1) handler(guard, guard, times[1]);
      if (target >= 3) handler(admin, admin, times[3]);
      const message = (user, text, time, internal = false, resolution = false) => {
        const record = { message_id: randomUUID(), dispute_id: issue.dispute_id, sender_user_id: user.user_id, message: text,
          created_at: iso(time), is_internal: internal, is_resolution: resolution, resolution_cycle: 0 };
        stamp('dispute_messages', record);
        audit(issue, 'Dispute Message Sent', user, time, { internal, resolution }, 'DISPUTE', issue.dispute_id);
        return record;
      };
      if (target >= 1) {
        message(resident, 'Please help check this parcel when you are available.', addWorkingMinutes(created, 5));
        message(guard, 'We are checking the delivery records and the parcel room.', times[1]);
        if (index % 3 === 0) {
          const noteTime = addWorkingMinutes(times[1], 3), secondary = guards.find(item => item.user_id !== guard.user_id);
          if (noteTime <= times.at(-1) && secondary) {
            const note = message(guard, '@' + actorName(secondary) + ' please check the storage shelf and share your findings.', noteTime, true);
            stamp('dispute_message_mentions', { message_id: note.message_id, user_id: secondary.user_id });
            handler(secondary, guard, noteTime);
            stamp('dispute_status_history', { history_id: randomUUID(), dispute_id: issue.dispute_id, previous_status: statuses[1], new_status: statuses[1],
              actor_user_id: guard.user_id, subject_user_id: secondary.user_id, note: actorName(secondary) + ' was added as a handler.', action: 'HANDLER_ADDED', created_at: iso(noteTime), reason: null });
          }
        }
      }
      if (target === 4) message(admin, issue.admin_resolution_notes, times[4], false, true);
      notify(resident, 'DISPUTE_UPDATED', 'Issue updated', 'Your sample issue is now ' + ({ OPEN: 'New', IN_REVIEW_GUARD: 'In review', ESCALATED: 'Escalated', IN_REVIEW_ADMIN: 'Investigation', RESOLVED: 'Closed' })[issue.status] + '.', times.at(-1), null, issue);
    }
  }
  return rows;
}

async function insertRows(db, table, records) {
  if (!records.length) return;
  assert.ok([...TABLES, 'audit_logs', 'notifications'].includes(table));
  const columns = Object.keys(records[0]);
  for (let index = 0; index < records.length; index += 400) {
    const batch = records.slice(index, index + 400);
    assert.ok(batch.every(row => Object.keys(row).length === columns.length));
    await db.query(`INSERT INTO ${identifier(table)} (${columns.map(identifier).join(',')})
      SELECT ${columns.map(identifier).join(',')} FROM jsonb_populate_recordset(NULL::${identifier(table)}, $1::jsonb)`, [JSON.stringify(batch)]);
  }
}
export async function replaceReportingDemo({ apply = false, validate = false, backupRoot = '/tmp' } = {}) {
  assert.equal(process.env.NODE_ENV, 'development', 'This reset is restricted to development.');
  const host = new URL(process.env.DATABASE_URL).hostname;
  assert.ok(['postgres', 'localhost', '127.0.0.1'].includes(host), 'Only a local development database is allowed.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='5s'");
    await db.query("SET LOCAL statement_timeout='90s'");
    await db.query("SELECT pg_advisory_xact_lock(hashtext('parcel-nexus-reporting-demo-reset'))");
    const today = localDate(Date.parse((await db.query('SELECT NOW() AS now')).rows[0].now));
    const endDate = today > '2026-10-31' ? '2026-10-31' : nextDate(today, -1);
    assert.ok(endDate >= '2026-10-01', 'The full March-October demo range is not available yet.');
    const staff = (await db.query("SELECT user_id,role,first_name,last_name FROM users WHERE status='ACTIVE' AND role IN ('ADMIN','GUARD') ORDER BY user_id")).rows;
    const residents = (await db.query("SELECT u.user_id,u.role,u.unit_id,t.full_unit_code FROM users u JOIN units t USING(unit_id) WHERE u.role='RESIDENT' AND u.status='ACTIVE' ORDER BY t.full_unit_code")).rows;
    const guards = staff.filter(row => row.role === 'GUARD'), admins = staff.filter(row => row.role === 'ADMIN');
    const rooms = (await db.query('SELECT id,name FROM parcel_rooms WHERE is_active ORDER BY name,id')).rows;
    const couriers = (await db.query("SELECT courier_id,courier_name FROM courier_companies WHERE status='ACTIVE' ORDER BY courier_name")).rows;
    assert.ok(guards.length && admins.length && residents.length >= 2 && rooms.length && couriers.length, 'Active staff, residents, rooms and couriers are required.');
    const unknownAudit = (await db.query('SELECT DISTINCT entity_type FROM audit_logs WHERE NOT(entity_type=ANY($1))', [[...PRESERVED_TYPES, ...OPERATIONAL_TYPES]])).rows;
    assert.equal(unknownAudit.length, 0, 'Unclassified audit records require review before deletion: ' + JSON.stringify(unknownAudit));
    let photos = [];
    try { photos = JSON.parse(await readFile('private-uploads/reporting-demo-photos.json', 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const generated = generateData({ residents, guards, admins, rooms, couriers, endDate, photos });
    const plan = { from: '2026-03-01', to: endDate, working_hours: '08:00-20:59 Asia/Kuala_Lumpur',
      counts: Object.fromEntries(Object.entries(generated).filter(([, records]) => records.length).map(([table, records]) => [table, records.length])) };
    // Every generated event is checked before any current data is removed.
    for (const [table, records] of Object.entries(generated)) for (const record of records) for (const [field, value] of Object.entries(record)) {
      if (value && (field.endsWith('_at') || field === 'collection_deadline')) {
        const time = Date.parse(value);
        assert.ok(localMinutes(time) >= OPEN && localMinutes(time) < CLOSE, `${table}.${field} is outside working hours: ${value}`);
        if (field !== 'collection_deadline' && field !== 'qr_expiry' && field !== 'expires_at') assert.ok(time <= at(endDate, CLOSE - 1), `Future demo activity in ${table}.${field}`);
      }
    }
    const before = await protectedSnapshot(db);
    if (!apply && !validate) { await db.query('ROLLBACK'); return { preview: true, ...plan, protected: before }; }
    // Locks also prevent live background jobs from racing the preservation checks.
    await db.query(`LOCK TABLE ${[...new Set([...TABLES, ...PROTECTED_TABLES, 'audit_logs', 'notifications'])].sort().map(identifier).join(',')} IN SHARE ROW EXCLUSIVE MODE`);
    assert.deepEqual(await protectedSnapshot(db), before, 'Protected data changed while planning; retry the reset.');
    const backup = { created_at: new Date().toISOString(), plan, protected: before, tables: {} };
    for (const table of TABLES) backup.tables[table] = (await db.query(`SELECT * FROM ${identifier(table)}`)).rows;
    backup.tables.audit_logs = (await db.query('SELECT * FROM audit_logs WHERE entity_type=ANY($1)', [OPERATIONAL_TYPES])).rows;
    backup.tables.notifications = (await db.query('SELECT * FROM notifications WHERE related_parcel_id IS NOT NULL OR related_dispute_id IS NOT NULL OR type=ANY($1)', [OPERATIONAL_NOTIFICATIONS])).rows;
    const backupDir = backupRoot + '/parcel-nexus-before-demo-' + new Date().toISOString().replace(/[:.]/g, '-');
    if (!validate) {
      await mkdir(backupDir, { mode: 0o700 });
      await writeFile(backupDir + '/operational-data.json', JSON.stringify(backup), { mode: 0o600, flag: 'wx' });
    }
    await db.query('DELETE FROM notifications WHERE related_parcel_id IS NOT NULL OR related_dispute_id IS NOT NULL OR type=ANY($1)', [OPERATIONAL_NOTIFICATIONS]);
    await db.query('DELETE FROM audit_logs WHERE entity_type=ANY($1)', [OPERATIONAL_TYPES]);
    // The user requested a complete demo reset; bypass only append-only operational guards inside this transaction.
    for (const table of IMMUTABLE_TABLES) await db.query(`ALTER TABLE ${identifier(table)} DISABLE TRIGGER USER`);
    for (const table of TABLES) await db.query(`DELETE FROM ${identifier(table)}`);
    for (const table of IMMUTABLE_TABLES) await db.query(`ALTER TABLE ${identifier(table)} ENABLE TRIGGER USER`);
    const insertOrder = ['parcels', 'parcel_collections', 'parcel_collection_items', 'collection_verification_sessions',
      'collection_verification_evidence', 'collection_barcode_attempts', 'disputes', 'dispute_collaborators',
      'dispute_status_history', 'dispute_messages', 'dispute_message_mentions', 'audit_logs', 'notifications'];
    for (const table of insertOrder) await insertRows(db, table, generated[table]);
    assert.deepEqual(await protectedSnapshot(db), before, 'Protected account, authentication or configuration data changed.');
    assert.equal((await db.query('SELECT count(*)::int AS count FROM parcels')).rows[0].count, generated.parcels.length);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM disputes')).rows[0].count, generated.disputes.length);
    const inconsistent = (await db.query(`SELECT count(*)::int AS count FROM parcels p WHERE
      (p.status='COLLECTED') IS DISTINCT FROM (p.collected_at IS NOT NULL) OR p.collected_at<p.created_at
      OR NOT EXISTS(SELECT 1 FROM users u WHERE u.user_id=p.resident_user_id AND u.unit_id=p.unit_id)`)).rows[0].count;
    assert.equal(inconsistent, 0, 'Parcel status, chronology or unit ownership is inconsistent.');
    assert.equal((await db.query(`SELECT count(*)::int AS count FROM parcels p
      WHERE p.deleted_at IS NULL AND p.status='PENDING_COLLECTION' AND p.collection_deadline<NOW()
      AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.deduplication_key=
        'parcel-overdue:'||p.parcel_id::text||':'||(EXTRACT(EPOCH FROM p.collection_deadline)*1000)::bigint::text)`)).rows[0].count,
    0, 'An overdue demo could trigger a real reminder after reset.');
    assert.equal((await db.query("SELECT count(*)::int AS count FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='D'")).rows[0].count, 0, 'A database guard was left disabled.');
    const summary = { ...plan, validated_only: validate, backup: validate ? null : backupDir + '/operational-data.json', preserved: before,
      monthly: (await db.query("SELECT to_char(created_at AT TIME ZONE 'Asia/Kuala_Lumpur','YYYY-MM') AS month,count(*)::int AS parcels FROM parcels GROUP BY 1 ORDER BY 1")).rows,
      parcel_statuses: (await db.query("SELECT CASE WHEN deleted_at IS NOT NULL THEN 'REMOVED' WHEN status='COLLECTED' THEN 'COLLECTED' WHEN collection_deadline<NOW() THEN 'OVERDUE' ELSE 'AWAITING_COLLECTION' END AS status,count(*)::int FROM parcels GROUP BY 1 ORDER BY 1")).rows,
      issue_statuses: (await db.query('SELECT status,count(*)::int FROM disputes GROUP BY 1 ORDER BY 1')).rows };
    await db.query(validate ? 'ROLLBACK' : 'COMMIT');
    return summary;
  } catch (error) { await db.query('ROLLBACK'); throw error; }
  finally { db.release(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await replaceReportingDemo({ apply: process.argv.includes('--apply'), validate: process.argv.includes('--validate') }), null, 2)); }
  catch (error) { console.error(error); process.exitCode = 1; }
  finally { await pool.end(); }
}
