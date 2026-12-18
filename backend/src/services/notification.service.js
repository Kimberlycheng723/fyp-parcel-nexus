import { pool } from "../db/pool.js";
import { emitToUser } from "../realtime/socket.js";
import { sendNotificationEmail } from "./email.service.js";
import { sendBrowserPush } from "./webPush.service.js";
import { ACTIVE_SESSIONS_PATH } from '../utils/securityAlerts.js';
import { mytDate, mytTime, parcelDescription, pickupDeadline, residentNotificationMessage } from '../utils/notificationCopy.js';
import { notificationEmailPresentation, REQUIRED_EMAIL_TYPES } from '../utils/notificationEmail.js';
import { isTransientEmailError, retryNotificationDelivery } from '../utils/notificationRetry.js';

const SECURITY_NOTICE_TYPES = ['PASSWORD_CHANGED', 'PASSWORD_RESET_COMPLETED', 'ACCOUNT_EMAIL_CHANGED'];
// Password notices always arrive in-app and by email; they are not preferences anyone can change.
const FIXED_EMAIL_ONLY_TYPES = ['PASSWORD_CHANGED', 'PASSWORD_RESET_COMPLETED'];
const PARCEL_NOTICE_TYPES = ['PARCEL_COLLECTED', 'COLLECTION_REVERSED', 'PARCEL_REMOVED'];
const PARCEL_ACTIVITY_SQL = "type IN ('PARCEL_ARRIVAL', 'PARCEL_OVERDUE', 'PARCEL_UNIT_CHANGED', 'PARCEL_ROOM_CHANGED', 'PARCEL_COLLECTED', 'COLLECTION_REVERSED', 'PARCEL_REMOVED')";
const STAFF_NOTIFICATION_TYPES = Object.freeze(['DISPUTE_UPDATED', 'NEW_DEVICE_SIGN_IN', ...SECURITY_NOTICE_TYPES]);
// Sign-in and password events shown under the Security tab.
const SECURITY_ACTIVITY_SQL = `type IN (${['NEW_DEVICE_SIGN_IN', ...SECURITY_NOTICE_TYPES].map(type => `'${type}'`).join(', ')})`;

export const NOTIFICATION_TYPES = Object.freeze([
  "PARCEL_ARRIVAL",
  "PARCEL_OVERDUE",
  "PARCEL_UNIT_CHANGED",
  "PARCEL_ROOM_CHANGED",
  "DISPUTE_UPDATED",
  "NEW_DEVICE_SIGN_IN",
  ...SECURITY_NOTICE_TYPES,
  ...PARCEL_NOTICE_TYPES
]);

const NOTIFICATION_TYPE_SET = new Set(NOTIFICATION_TYPES);
const ROLE_NOTIFICATION_POLICY = Object.freeze({
  RESIDENT: Object.freeze({
    notificationTypes: NOTIFICATION_TYPES,
    optionalChannels: Object.freeze([
      "email_enabled",
      "browser_push_enabled"
    ])
  }),
  ADMIN: Object.freeze({
    notificationTypes: STAFF_NOTIFICATION_TYPES,
    optionalChannels: Object.freeze(["email_enabled", "browser_push_enabled"])
  }),
  GUARD: Object.freeze({
    notificationTypes: STAFF_NOTIFICATION_TYPES,
    optionalChannels: Object.freeze(["email_enabled", "browser_push_enabled"])
  }),
  SUPER_ADMIN: Object.freeze({
    notificationTypes: Object.freeze(['NEW_DEVICE_SIGN_IN', ...SECURITY_NOTICE_TYPES]),
    optionalChannels: Object.freeze(["email_enabled", "browser_push_enabled"])
  })
});
const MAX_NOTIFICATION_TITLE_LENGTH = 160;
const MAX_NOTIFICATION_MESSAGE_LENGTH = 1000;

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value || ""
  );
}

function normalizeText(value, maxLength) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

function toPositiveInteger(value, fallback, maximum) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback;
  }

  return Math.min(parsed, maximum);
}

function toSafeNotification(row, recipientRole) {
  const issueText = value => row.type === 'DISPUTE_UPDATED' && typeof value === 'string'
    ? value.replace(/\bDisputes\b/g, 'Issues').replace(/\bDispute\b/g, 'Issue').replace(/\bdisputes\b/g, 'issues').replace(/\bdispute\b/g, 'issue') : value;
  return {
    notification_id: row.notification_id,
    type: row.type,
    title: issueText(row.title),
    message: issueText(residentNotificationMessage(row, recipientRole)),
    related_parcel_id: row.related_parcel_id,
    related_dispute_id: row.related_dispute_id,
    is_read: Boolean(row.is_read),
    read_at: row.read_at,
    created_at: row.created_at,
    ...(row.type === 'PARCEL_ARRIVAL' ? { parcel_count: row.group_keys?.length || 1 } : {}),
    ...(row.type === 'PARCEL_OVERDUE' ? { parcel_count: row.group_keys?.length || 1 } : {}),
    ...(row.thread_count > 1 ? { thread_count: row.thread_count } : {}),
    ...(row.type === 'NEW_DEVICE_SIGN_IN' ? { action_url: ACTIVE_SESSIONS_PATH } : {})
  };
}

function getRoleNotificationPolicy(role) {
  return ROLE_NOTIFICATION_POLICY[role] || null;
}

function toSafePreference(row) {
  return {
    notification_type: row.notification_type,
    in_app_enabled: true,
    email_enabled: REQUIRED_EMAIL_TYPES.has(row.notification_type) || Boolean(row.email_enabled),
    browser_push_enabled: row.notification_type !== 'PASSWORD_RESET_COMPLETED' && Boolean(row.browser_push_enabled)
  };
}

async function getNotificationRecipient(userId, client = pool) {
  const result = await client.query(
    `
      SELECT user_id, email, role, first_name, last_name
      FROM users
      WHERE user_id = $1
        AND status <> 'DEACTIVATED'
      LIMIT 1
    `,
    [userId]
  );

  return result.rows[0] || null;
}

async function ensurePreferenceRows(recipient, client = pool) {
  const policy = getRoleNotificationPolicy(recipient?.role);

  if (!policy) {
    return;
  }

  await client.query(
    `
      INSERT INTO notification_preferences (
        user_id,
        notification_type,
        in_app_enabled,
        email_enabled,
        browser_push_enabled
      )
      SELECT
        $1,
        notification_type,
        TRUE,
        TRUE,
        notification_type = ANY($3::text[])
      FROM UNNEST($2::text[]) AS notification_type
      ON CONFLICT (user_id, notification_type) DO NOTHING
    `,
    [recipient.user_id, policy.notificationTypes.filter(type => !FIXED_EMAIL_ONLY_TYPES.includes(type)), ['PARCEL_ARRIVAL', 'NEW_DEVICE_SIGN_IN', 'ACCOUNT_EMAIL_CHANGED']]
  );
}

async function getPreferenceRows(recipient, client = pool) {
  await ensurePreferenceRows(recipient, client);

  const result = await client.query(
    `
      SELECT
        notification_type,
        in_app_enabled,
        email_enabled,
        browser_push_enabled
      FROM notification_preferences
      WHERE user_id = $1 AND notification_type = ANY($2::text[])
      ORDER BY CASE notification_type
        WHEN 'PARCEL_ARRIVAL' THEN 1
        WHEN 'PARCEL_OVERDUE' THEN 2
        WHEN 'DISPUTE_UPDATED' THEN 3
        WHEN 'NEW_DEVICE_SIGN_IN' THEN 5
        ELSE 5
      END
    `,
    [recipient.user_id, getRoleNotificationPolicy(recipient.role).notificationTypes.filter(type => !FIXED_EMAIL_ONLY_TYPES.includes(type))]
  );

  return result.rows;
}

async function deliverInApp(envelope) {
  emitToUser(
    envelope.recipient.user_id,
    "notification:created",
    envelope.threadUpdate ? { ...envelope.notification, updated: true } : envelope.notification,
    envelope.deliveryContext?.excludedSessionId
  );

  return {
    channel: "IN_APP",
    delivered: true // The committed notification is already available in the in-app inbox.
  };
}

async function deliverEmail(envelope) {
  const { recipient, notification, previousEmail, pushVariant } = envelope;
  const addresses = new Set([recipient.email]);
  if (notification.type === 'ACCOUNT_EMAIL_CHANGED' && previousEmail && previousEmail.toLowerCase() !== recipient.email.toLowerCase()) {
    addresses.add(previousEmail);
  }
  // Send separately so the previous inbox never receives the new address in headers or body.
  const results = await Promise.allSettled([...addresses].map(to => retryNotificationDelivery(() => sendNotificationEmail({
    to, name: [recipient.first_name, recipient.last_name].filter(Boolean).join(' '),
    title: notification.title, message: notification.message,
    ...notificationEmailPresentation(notification, pushVariant, recipient.role)
  }), isTransientEmailError)));
  for (const result of results) {
    if (result.status === 'rejected') {
      const code = result.reason?.code;
      const safeCode = typeof code === 'string' && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : '';
      console.error(`Notification EMAIL delivery failed for notification ${notification.notification_id}${safeCode}.`);
    }
  }

  return {
    channel: "EMAIL",
    delivered: results.every(result => result.value?.sent),
    skipped: results.every(result => result.value?.skipped),
    failed: results.some(result => result.status === 'rejected')
  };
}

async function deliverBrowserPush(envelope) {
  return sendBrowserPush({
    userId: envelope.recipient.user_id,
    role: envelope.recipient.role,
    notification: envelope.notification,
    pushVariant: envelope.pushVariant,
    ...(envelope.notification.type === 'NEW_DEVICE_SIGN_IN' ? { subscriptionIds: envelope.deliveryContext?.pushSubscriptionIds || [] } : {})
  });
}

const CHANNEL_ADAPTERS = Object.freeze([
  {
    channel: "IN_APP",
    preference: "in_app_enabled",
    deliver: deliverInApp
  },
  {
    channel: "EMAIL",
    preference: "email_enabled",
    deliver: deliverEmail
  },
  {
    channel: "BROWSER_PUSH",
    preference: "browser_push_enabled",
    deliver: deliverBrowserPush
  }
]);

export async function persistNotification({
  client = pool,
  recipientUserId,
  type,
  title,
  message,
  relatedParcelId = null,
  relatedDisputeId = null,
  deduplicationKey = null,
  previousEmail = null,
  pushVariant = null,
  groupKeys = [],
  threadKey = null,
  threadCopy = null
}) {
  if (!NOTIFICATION_TYPE_SET.has(type)) {
    throw new Error(`Unsupported notification type: ${type}`);
  }

  const normalizedTitle = normalizeText(title, MAX_NOTIFICATION_TITLE_LENGTH);
  const normalizedMessage = normalizeText(message, MAX_NOTIFICATION_MESSAGE_LENGTH);

  if (!normalizedTitle || !normalizedMessage) {
    throw new Error("Notification title and message are required.");
  }

  const recipient = await getNotificationRecipient(recipientUserId, client);

  if (!recipient) {
    return null;
  }

  const policy = getRoleNotificationPolicy(recipient.role);

  if (!policy?.notificationTypes.includes(type)) {
    throw new Error(`Notification type ${type} is not supported for role ${recipient.role}.`);
  }

  const preferences = await getPreferenceRows(recipient, client);
  const preference = FIXED_EMAIL_ONLY_TYPES.includes(type)
    ? { notification_type: type, email_enabled: true, browser_push_enabled: false }
    : preferences.find((item) => item.notification_type === type);

  // A thread (replies or mentions on one issue) keeps one unread notification per person:
  // a new message updates it and moves it to the top instead of adding another.
  if (threadKey && threadCopy) {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`notification-thread:${recipient.user_id}:${threadKey}`]);
    const existing = (await client.query(
      `SELECT notification_id, thread_count FROM notifications
       WHERE recipient_user_id = $1 AND thread_key = $2 AND is_read = FALSE
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [recipient.user_id, threadKey]
    )).rows[0];
    if (existing) {
      const count = existing.thread_count + 1;
      const copy = threadCopy(count);
      const updated = await client.query(
        `UPDATE notifications SET thread_count = $2, title = $3, message = $4, created_at = NOW()
         WHERE notification_id = $1
         RETURNING notification_id, type, title, message, related_parcel_id, related_dispute_id, is_read, read_at, created_at, thread_count`,
        [existing.notification_id, count, normalizeText(copy.title, MAX_NOTIFICATION_TITLE_LENGTH),
          normalizeText(copy.message, MAX_NOTIFICATION_MESSAGE_LENGTH)]
      );
      return {
        notification: toSafeNotification(updated.rows[0], recipient.role),
        recipient,
        preferences: toSafePreference(preference),
        previousEmail,
        pushVariant,
        threadUpdate: true
      };
    }
  }

  const insertResult = await client.query(
    `
      INSERT INTO notifications (
        recipient_user_id,
        type,
        title,
        message,
        related_parcel_id,
        related_dispute_id,
        deduplication_key,
        group_keys,
        thread_key
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text[], $9)
      ON CONFLICT (deduplication_key)
        WHERE deduplication_key IS NOT NULL
        DO NOTHING
      RETURNING
        notification_id,
        type,
        title,
        message,
        related_parcel_id,
        related_dispute_id,
        is_read,
        read_at,
        group_keys,
        thread_count,
        created_at
    `,
    [
      recipient.user_id,
      type,
      normalizedTitle,
      normalizedMessage,
      relatedParcelId,
      relatedDisputeId,
      deduplicationKey,
      groupKeys,
      threadKey
    ]
  );

  if (!insertResult.rows[0]) {
    return null;
  }

  return {
    notification: toSafeNotification(insertResult.rows[0], recipient.role),
    recipient,
    preferences: toSafePreference(preference),
    previousEmail,
    pushVariant
  };
}

// The notice is already saved and shown in-app; sending email and push can take seconds
// (and retries), so the user's action replies first and delivery finishes in the background.
export function deliverNotificationsInBackground(envelopes, context = 'notification') {
  const list = (Array.isArray(envelopes) ? envelopes : [envelopes]).filter(Boolean);
  if (!list.length) return;
  void Promise.all(list.map(envelope => deliverPersistedNotification(envelope)))
    .catch(error => console.error(`Unable to deliver ${context} notifications.`, error));
}

export async function deliverPersistedNotification(envelope) {
  if (!envelope?.notification || !envelope?.recipient) {
    return [];
  }

  // An updated thread was already emailed when it was created; email again only after it is read.
  const enabledAdapters = CHANNEL_ADAPTERS.filter(
    (adapter) => envelope.preferences?.[adapter.preference] === true
      && !(envelope.threadUpdate && adapter.channel === "EMAIL")
  );

  const results = await Promise.all(
    enabledAdapters.map(async (adapter) => {
      try {
        return await adapter.deliver(envelope);
      } catch (error) {
        console.error(
          `Notification ${adapter.channel} delivery failed for notification ${envelope.notification.notification_id}.`
        );

        return {
          channel: adapter.channel,
          delivered: false,
          failed: true
        };
      }
    })
  );

  return results;
}

function trackingList(items, limit = 5) {
  const shown = items.slice(0, limit).map((item) => item.trackingNumber).join(', ');
  return items.length > limit ? `${shown} and ${items.length - limit} more` : shown;
}

function roomList(items) {
  const rooms = [...new Set(items.map((item) => item.parcelRoomName?.trim()).filter(Boolean))];
  return rooms.length <= 1 ? (rooms[0] || '') : `${rooms.slice(0, -1).join(', ')} and ${rooms.at(-1)}`;
}

// One arrival notice per resident per registration batch: a single parcel keeps its own
// notice, several become "3 parcels ready for collection".
export async function persistParcelArrivalBatchNotifications({ client, courierName, parcels }) {
  if (!parcels.length) return [];
  const { rows } = await client.query(
    `
      SELECT p.parcel_id, p.resident_user_id
      FROM parcels p JOIN users resident ON resident.user_id = p.resident_user_id
      WHERE p.parcel_id = ANY($1::uuid[]) AND p.deleted_at IS NULL
        AND resident.role = 'RESIDENT'
        AND resident.status <> 'DEACTIVATED'
    `,
    [parcels.map((parcel) => parcel.parcelId)]
  );
  const residentByParcel = new Map(rows.map((row) => [row.parcel_id, row.resident_user_id]));
  const byResident = new Map();
  for (const parcel of parcels) {
    const residentId = residentByParcel.get(parcel.parcelId);
    if (!residentId) continue;
    if (!byResident.has(residentId)) byResident.set(residentId, []);
    byResident.get(residentId).push(parcel);
  }

  const envelopes = [];
  for (const [recipientUserId, items] of byResident) {
    const [first] = items;
    const room = roomList(items);
    const envelope = items.length === 1
      ? await persistNotification({
        client,
        recipientUserId,
        type: "PARCEL_ARRIVAL",
        title: "Parcel ready for collection",
        message: `Your ${parcelDescription(courierName, first.trackingNumber)} is ready to collect${room ? ` at ${room}` : ""}.${pickupDeadline(first.collectionDeadline)}`,
        relatedParcelId: first.parcelId,
        deduplicationKey: `parcel-arrival:${first.parcelId}`
      })
      : await persistNotification({
        client,
        recipientUserId,
        type: "PARCEL_ARRIVAL",
        title: `${items.length} parcels ready for collection`,
        message: `${items.length} parcels${courierName ? ` from ${courierName}` : ''} are ready to collect${room ? ` at ${room}` : ''}: ${trackingList(items)}.${mytDate(first.collectionDeadline) ? ` Please collect them by ${mytDate(first.collectionDeadline)}.` : ''}`,
        pushVariant: 'PARCELS_ARRIVED',
        deduplicationKey: `parcel-arrival:${first.parcelId}`,
        groupKeys: items.map((item) => `parcel-arrival:${item.parcelId}`)
      });
    if (envelope) envelopes.push(envelope);
  }
  return envelopes;
}

export async function persistParcelUnitChangeNotifications({ client, previous, parcel, auditId }) {
  const recipients = [
    { userId: previous.resident_user_id, oldUnit: true },
    { userId: parcel.resident_user_id, oldUnit: false }
  ];
  const envelopes = [];
  for (const { userId, oldUnit } of recipients) {
    if (!userId || (oldUnit && userId === parcel.resident_user_id)) continue;
    const envelope = await persistNotification({ client, recipientUserId: userId, type: 'PARCEL_UNIT_CHANGED',
      title: oldUnit ? 'Parcel reassigned' : 'Parcel assigned to your unit',
      message: oldUnit
        ? `The ${parcelDescription(previous.courier_name, previous.tracking_number)} is no longer assigned to your unit. You don't need to collect it.`
        : `A ${parcelDescription(parcel.courier_name, parcel.tracking_number)} has been assigned to your unit.${parcel.parcel_room_name ? ` Please collect it from ${parcel.parcel_room_name}${mytDate(parcel.collection_deadline) ? ` by ${mytDate(parcel.collection_deadline)}` : ''}.` : pickupDeadline(parcel.collection_deadline)}`,
      pushVariant: oldUnit ? 'PREVIOUS_UNIT' : null,
      relatedParcelId: oldUnit ? null : parcel.parcel_id,
      deduplicationKey: `parcel-unit-change:${auditId}:${userId}` });
    if (envelope) envelopes.push(envelope);
  }
  return envelopes;
}

export async function persistParcelRoomChangeNotification({ client, previous, parcel, auditId }) {
  if (!parcel.resident_user_id) return null;
  const previousRoom = previous.parcel_room_name || 'Unassigned';
  return persistNotification({
    client,
    recipientUserId: parcel.resident_user_id,
    type: 'PARCEL_ROOM_CHANGED',
    title: 'Parcel moved',
    message: `Your ${parcelDescription(parcel.courier_name, parcel.tracking_number)} was moved${previous.parcel_room_name ? ` from ${previousRoom}` : ''} to ${parcel.parcel_room_name}. Please collect it from ${parcel.parcel_room_name}.`,
    relatedParcelId: parcel.parcel_id,
    deduplicationKey: `parcel-room-change:${auditId}:${parcel.resident_user_id}`
  });
}

export function persistParcelLifecycleNotice({ client, parcel, type, auditId }) {
  if (!parcel.resident_user_id) return null;
  const description = parcelDescription(parcel.courier_name, parcel.tracking_number);
  const removed = type === 'PARCEL_REMOVED';
  return persistNotification({ client, recipientUserId: parcel.resident_user_id, type,
    title: removed ? 'Parcel removed' : 'Parcel back in your collection list',
    message: removed
      ? `The ${description} has been removed from your unit's records. Please contact management if you have any questions.`
      : `The collection record for your ${description} was corrected. Your parcel is now pending collection${parcel.parcel_room_name ? ` at ${parcel.parcel_room_name}` : ''}.${pickupDeadline(parcel.collection_deadline)}`,
    relatedParcelId: removed ? null : parcel.parcel_id,
    deduplicationKey: `${type}:${auditId}` });
}

export function persistCollectionCompletedNotice({ client, recipientUserId, collectionId, collectedAt, count }) {
  return persistNotification({ client, recipientUserId, type: 'PARCEL_COLLECTED',
    title: count === 1 ? 'Parcel collected' : 'Parcels collected',
    message: `${count === 1 ? '1 parcel was collected' : `${count} parcels were collected`} for your unit on ${mytDate(collectedAt)} at ${mytTime(collectedAt)} (MYT). If you don't recognise this collection, please contact management.`,
    pushVariant: count === 1 ? null : 'PARCELS_COLLECTED',
    deduplicationKey: `collection-completed:${collectionId}` });
}

export function persistAccountSecurityNotice({ client, recipientUserId, type, auditLog, previousEmail }) {
  const [title, message] = {
    PASSWORD_CHANGED: ['Your password was changed',
      `Your account password was changed on ${mytDate(auditLog.created_at)} at ${mytTime(auditLog.created_at)} (MYT). If this wasn't you, reset your password and contact management.`],
    PASSWORD_RESET_COMPLETED: ['Password reset completed', "Your account password was reset. If you didn't request this, contact management."],
    ACCOUNT_EMAIL_CHANGED: ['Account email changed', "The sign-in email for your account was changed. If you didn't make this change, contact management."]
  }[type];
  return persistNotification({ client, recipientUserId, type, title, message,
    previousEmail,
    deduplicationKey: `${type}:${auditLog.audit_log_id}` });
}

export async function listNotifications({ requester, filters = {} }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  const page = toPositiveInteger(filters.page, 1, 100000);
  const limit = toPositiveInteger(filters.limit, 20, 100);
  const offset = (page - 1) * limit;
  const unreadFilter = filters.unread_only;

  if (unreadFilter !== undefined && !["true", "false", true, false].includes(unreadFilter)) {
    return { error: "INVALID_UNREAD_FILTER" };
  }

  const unreadOnly = unreadFilter === true || unreadFilter === "true";
  const category = filters.category;
  if (category !== undefined && !['parcels', 'disputes', 'security'].includes(category)) return { error: 'INVALID_NOTIFICATION_CATEGORY' };
  if (unreadOnly && category) return { error: 'INVALID_NOTIFICATION_CATEGORY' };
  const params = [requester.user_id];
  const whereClauses = ["recipient_user_id = $1"];

  if (unreadOnly) {
    whereClauses.push("is_read = FALSE");
  }
  if (category === 'parcels') whereClauses.push(PARCEL_ACTIVITY_SQL);
  if (category === 'disputes') whereClauses.push("type = 'DISPUTE_UPDATED'");
  if (category === 'security') whereClauses.push(SECURITY_ACTIVITY_SQL);

  params.push(limit, offset);
  const result = await pool.query(
    `
      SELECT
        notification_id,
        type,
        title,
        message,
        related_parcel_id,
        related_dispute_id,
        is_read,
        read_at,
        created_at,
        group_keys,
        thread_count,
        COUNT(*) OVER() AS total_count
      FROM notifications
      WHERE ${whereClauses.join(" AND ")}
      ORDER BY created_at DESC, notification_id DESC
      LIMIT $2 OFFSET $3
    `,
    params
  );
  const countsResult = await pool.query(
    `
      SELECT
        COUNT(*)::int AS all_count,
        COUNT(*) FILTER (WHERE is_read = FALSE)::int AS unread_count,
        COUNT(*) FILTER (WHERE ${PARCEL_ACTIVITY_SQL})::int AS parcel_count,
        COUNT(*) FILTER (WHERE type = 'DISPUTE_UPDATED')::int AS dispute_count,
        COUNT(*) FILTER (WHERE ${SECURITY_ACTIVITY_SQL})::int AS security_count
      FROM notifications
      WHERE recipient_user_id = $1
    `,
    [requester.user_id]
  );
  const counts = countsResult.rows[0] || {};
  const total = Number(result.rows[0]?.total_count ?? counts[unreadOnly ? 'unread_count' : category === 'parcels' ? 'parcel_count' : category === 'disputes' ? 'dispute_count' : category === 'security' ? 'security_count' : 'all_count'] ?? 0);

  return {
    notifications: result.rows.map(row => toSafeNotification(row, requester.role)),
    counts: {
      all: Number(counts.all_count || 0),
      unread: Number(counts.unread_count || 0),
      parcels: Number(counts.parcel_count || 0),
      disputes: Number(counts.dispute_count || 0),
      security: Number(counts.security_count || 0)
    },
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit)
    }
  };
}

export async function getUnreadNotificationCount({ requester }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  const result = await pool.query(
    `
      SELECT COUNT(*)::int AS unread_count
      FROM notifications
      WHERE recipient_user_id = $1
        AND is_read = FALSE
    `,
    [requester.user_id]
  );

  return {
    unread_count: Number(result.rows[0]?.unread_count || 0)
  };
}

export async function markNotificationRead({ requester, notificationId }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  if (!isUuid(notificationId)) {
    return { error: "INVALID_NOTIFICATION_ID" };
  }

  const result = await pool.query(
    `
      UPDATE notifications
      SET
        is_read = TRUE,
        read_at = COALESCE(read_at, NOW())
      WHERE notification_id = $1
        AND recipient_user_id = $2
      RETURNING
        notification_id,
        type,
        title,
        message,
        related_parcel_id,
        related_dispute_id,
        is_read,
        read_at,
        group_keys,
        thread_count,
        created_at
    `,
    [notificationId, requester.user_id]
  );

  if (!result.rows[0]) {
    return { error: "NOTIFICATION_NOT_FOUND" };
  }

  return {
    notification: toSafeNotification(result.rows[0], requester.role)
  };
}

export async function markAllNotificationsRead({ requester }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  const result = await pool.query(
    `
      UPDATE notifications
      SET
        is_read = TRUE,
        read_at = NOW()
      WHERE recipient_user_id = $1
        AND is_read = FALSE
      RETURNING notification_id
    `,
    [requester.user_id]
  );

  return {
    updated_count: result.rowCount
  };
}

export async function getNotificationPreferences({ requester }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  const recipient = await getNotificationRecipient(requester.user_id);

  if (!recipient) {
    return { error: "FORBIDDEN" };
  }

  const preferences = await getPreferenceRows(recipient);

  return {
    preferences: preferences.map((preference) =>
      toSafePreference(preference)
    )
  };
}

function normalizePreferenceUpdates(input, role) {
  const policy = getRoleNotificationPolicy(role);

  if (!policy) {
    return { error: "FORBIDDEN" };
  }

  const preferences = Array.isArray(input?.preferences)
    ? input.preferences
    : input?.notification_type
      ? [input]
      : [];

  if (preferences.length === 0) {
    return { error: "PREFERENCES_REQUIRED" };
  }

  const normalized = [];
  const seenTypes = new Set();

  for (const preference of preferences) {
    const type = typeof preference.notification_type === "string"
      ? preference.notification_type.trim().toUpperCase()
      : "";

    if (!NOTIFICATION_TYPE_SET.has(type)) {
      return { error: "INVALID_NOTIFICATION_TYPE" };
    }

    if (!policy.notificationTypes.includes(type) || FIXED_EMAIL_ONLY_TYPES.includes(type)) {
      return { error: "INVALID_NOTIFICATION_TYPE_FOR_ROLE" };
    }

    if (seenTypes.has(type)) {
      return { error: "DUPLICATE_NOTIFICATION_TYPE" };
    }

    seenTypes.add(type);

    if (Object.hasOwn(preference, "in_app_enabled") && preference.in_app_enabled !== true) {
      return { error: "IN_APP_REQUIRED" };
    }

    const optionalChannels = [
      "email_enabled",
      "browser_push_enabled"
    ];
    const update = {
      notification_type: type,
      email_enabled: null,
      browser_push_enabled: null
    };
    let hasUpdate = false;

    for (const channel of optionalChannels) {
      if (!Object.hasOwn(preference, channel)) {
        continue;
      }

      if (!policy.optionalChannels.includes(channel)) {
        return { error: "UNSUPPORTED_NOTIFICATION_CHANNEL" };
      }

      if (typeof preference[channel] !== "boolean") {
        return { error: "INVALID_PREFERENCE_VALUE" };
      }
      if (channel === 'email_enabled' && !preference[channel] && REQUIRED_EMAIL_TYPES.has(type)) {
        return { error: 'UNSUPPORTED_NOTIFICATION_CHANNEL' };
      }

      update[channel] = preference[channel];
      hasUpdate = true;
    }

    if (!hasUpdate && !Object.hasOwn(preference, "in_app_enabled")) {
      return { error: "PREFERENCE_UPDATE_REQUIRED" };
    }

    normalized.push(update);
  }

  return { value: normalized };
}

export async function updateNotificationPreferences({ requester, input }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  const recipient = await getNotificationRecipient(requester.user_id);

  if (!recipient) {
    return { error: "FORBIDDEN" };
  }

  const validation = normalizePreferenceUpdates(input, recipient.role);

  if (validation.error) {
    return validation;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await ensurePreferenceRows(recipient, client);

    for (const preference of validation.value) {
      await client.query(
        `
          UPDATE notification_preferences
          SET
            in_app_enabled = TRUE,
            email_enabled = COALESCE($1::boolean, email_enabled),
            browser_push_enabled = COALESCE($2::boolean, browser_push_enabled)
          WHERE user_id = $3
            AND notification_type = $4
        `,
        [
          preference.email_enabled,
          preference.browser_push_enabled,
          requester.user_id,
          preference.notification_type
        ]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return getNotificationPreferences({ requester });
}

export async function findOverdueNotificationCandidates({ limit = 100 } = {}) {
  const safeLimit = toPositiveInteger(limit, 100, 500);
  const result = await pool.query(
    `
      SELECT
        p.parcel_id,
        p.tracking_number,
        c.courier_name,
        p.collection_deadline::text AS collection_deadline,
        reminder.ordinality::int AS reminder_number,
        (reminder.days #>> '{}')::int AS reminder_days,
        'parcel-overdue:' || p.parcel_id::text || ':' || (EXTRACT(EPOCH FROM p.collection_deadline)*1000)::bigint::text
          || CASE WHEN reminder.ordinality=1 THEN '' ELSE ':reminder-' || reminder.ordinality::text END AS deduplication_key,
        resident.user_id AS recipient_user_id
      FROM parcels p
      CROSS JOIN LATERAL jsonb_array_elements(p.overdue_reminder_days) WITH ORDINALITY AS reminder(days, ordinality)
      INNER JOIN courier_companies c ON c.courier_id = p.courier_id
      INNER JOIN users resident
        ON resident.user_id = p.resident_user_id
        AND resident.role = 'RESIDENT'
        AND resident.status <> 'DEACTIVATED'
      WHERE p.status = 'PENDING_COLLECTION'
        AND p.deleted_at IS NULL
        AND p.collection_deadline IS NOT NULL
        AND reminder.days <> 'null'::jsonb
        AND p.collection_deadline + (reminder.days #>> '{}')::int * INTERVAL '1 day' <= NOW()
        AND NOT EXISTS (
          SELECT 1
          FROM notifications existing_notification
            WHERE existing_notification.deduplication_key = 'parcel-overdue:' || p.parcel_id::text || ':' || (EXTRACT(EPOCH FROM p.collection_deadline)*1000)::bigint::text
              || CASE WHEN reminder.ordinality=1 THEN '' ELSE ':reminder-' || reminder.ordinality::text END
            OR existing_notification.group_keys @> ARRAY['parcel-overdue:' || p.parcel_id::text || ':' || (EXTRACT(EPOCH FROM p.collection_deadline)*1000)::bigint::text
              || CASE WHEN reminder.ordinality=1 THEN '' ELSE ':reminder-' || reminder.ordinality::text END]
            OR (reminder.ordinality=1 AND existing_notification.deduplication_key = 'parcel-overdue:' || p.parcel_id::text
              AND existing_notification.recipient_user_id=resident.user_id
              AND existing_notification.created_at>=p.collection_deadline
              AND NOT EXISTS (SELECT 1 FROM audit_logs reassignment
                WHERE reassignment.entity_type='PARCEL' AND reassignment.entity_id=p.parcel_id
                  AND reassignment.action='Parcel Edited' AND reassignment.metadata->'changes' ? 'collection_deadline'
                  AND reassignment.created_at>existing_notification.created_at))
        )
      ORDER BY p.collection_deadline ASC, p.parcel_id ASC, reminder.ordinality ASC
      LIMIT $1
    `,
    [safeLimit]
  );

  return result.rows;
}

// One reminder per resident per round. Each parcel is re-checked under a lock, so a parcel
// collected, removed or reassigned since the sweep started is left out.
export async function createOverdueNotifications(candidates) {
  if (!candidates.length) return { created: false };
  const client = await pool.connect();
  let envelope;
  try {
    await client.query('BEGIN');
    const due = [];
    for (const candidate of candidates) {
      const { rows } = await client.query(`SELECT p.tracking_number, c.courier_name, room.name AS parcel_room_name
        FROM parcels p JOIN courier_companies c ON c.courier_id=p.courier_id
        LEFT JOIN parcel_rooms room ON room.id=p.parcel_room_id
        WHERE p.parcel_id=$1 AND resident_user_id=$2 AND p.status='PENDING_COLLECTION' AND p.deleted_at IS NULL
          AND collection_deadline=$3::timestamptz
          AND overdue_reminder_days->($4::int-1) <> 'null'::jsonb
          AND (overdue_reminder_days->>($4::int-1))::int=$5
          AND collection_deadline + $5::int * INTERVAL '1 day' <= clock_timestamp()
        FOR UPDATE OF p`, [candidate.parcel_id, candidate.recipient_user_id, candidate.collection_deadline,
        candidate.reminder_number, candidate.reminder_days]);
      if (rows.length) due.push({ ...candidate, ...rows[0] });
    }
    if (due.length) {
      const [first] = due;
      const later = Number(first.reminder_number) > 1;
      const items = due.map((item) => ({ trackingNumber: item.tracking_number, parcelRoomName: item.parcel_room_name }));
      const room = roomList(items);
      if (due.length === 1) {
        const parcel = `Your ${parcelDescription(first.courier_name, first.tracking_number)}`;
        envelope = await persistNotification({
          client, recipientUserId: first.recipient_user_id, type: 'PARCEL_OVERDUE',
          title: later ? 'Parcel still awaiting collection' : 'Parcel overdue',
          message: later
            ? `${parcel} is still waiting${room ? ` at ${room}` : ''}. Please collect it as soon as you can.`
            : `${parcel} was due for collection on ${mytDate(first.collection_deadline)}. Please collect it${room ? ` from ${room}` : ''} as soon as possible.`,
          pushVariant: later ? 'LATER_OVERDUE' : null,
          relatedParcelId: first.parcel_id, deduplicationKey: first.deduplication_key
        });
      } else {
        envelope = await persistNotification({
          client, recipientUserId: first.recipient_user_id, type: 'PARCEL_OVERDUE',
          title: later ? `${due.length} parcels still awaiting collection` : `${due.length} parcels overdue`,
          message: later
            ? `${due.length} of your parcels are still waiting${room ? ` at ${room}` : ''}: ${trackingList(items)}. Please collect them as soon as you can.`
            : `${due.length} of your parcels are past their collection deadline: ${trackingList(items)}. Please collect them${room ? ` from ${room}` : ''} as soon as possible.`,
          pushVariant: later ? 'LATER_PARCELS_OVERDUE' : 'PARCELS_OVERDUE',
          deduplicationKey: first.deduplication_key,
          groupKeys: due.map((item) => item.deduplication_key)
        });
      }
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
  if (!envelope) return { created: false };
  const delivery = await deliverPersistedNotification(envelope);
  return { created: true, notification: envelope.notification, delivery };
}
