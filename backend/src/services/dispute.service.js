import { pool } from "../db/pool.js";
import { residentAvatarInitial } from '../../shared/residentAvatar.mjs';
import { residentIssueReplyMessage } from '../utils/notificationCopy.js';
import { emitToUser } from "../realtime/socket.js";
import {
  deliverPersistedNotification,
  persistNotification
} from "./notification.service.js";
import { AUDIT_ACTIONS, recordAuditLog, recordAuditLogSafely } from "./audit.service.js";
import { ISSUE_TYPES, validateCreateIssue, validateReportedParcel } from '../utils/issueReporting.js';
import { parseDraftVersion } from '../utils/issueDrafts.js';
import { clearLockedIssueDraft, getActiveResidentUnit, lockResidentIssueDraft, lockStaffIssueDraft, removeDraftEvidence } from './issueDraft.service.js';
import { getActiveCourierById, listActiveCouriers } from './courier.service.js';
import { issueCollaboratorsSelect, issueMessagesSelect, issueLatestActivityTime, issueHandledBy, issueUnreadMentionsViewer, issueUnassigned, issueOpenOverWeek, residentIssueUpdateJoin } from '../utils/issueCardSql.js';
import { validateResolutionResponse } from '../utils/issueResolution.js';
import { canTransitionIssue, residentIssueStatusNotice } from '../utils/issueWorkflow.js';
import { DISPUTE_ISSUE_TYPES as issueCategories, canChangeResidentIssueCategory, disputeIssueLabel } from '../../shared/issueLabels.mjs';

export const DISPUTE_ISSUE_TYPES = ISSUE_TYPES;

export const DISPUTE_STATUSES = Object.freeze([
  "OPEN",
  "IN_REVIEW_GUARD",
  "ESCALATED",
  "IN_REVIEW_ADMIN",
  "RESOLVED"
]);

const ISSUE_TYPE_SET = new Set(DISPUTE_ISSUE_TYPES);
const STATUS_SET = new Set(DISPUTE_STATUSES);
const STAFF_ROLES = new Set(["GUARD", "ADMIN"]);
const MAX_DISPUTE_MESSAGE_LENGTH = 2000;

const disputeCourierJoins = `
  LEFT JOIN courier_companies c ON c.courier_id = p.courier_id
  LEFT JOIN courier_companies reported_courier ON d.parcel_id IS NULL
    AND LOWER(reported_courier.courier_name) = LOWER(d.reported_courier_name)
`;

const disputeSelect = (viewer = 'NULL::uuid', activityTime = issueLatestActivityTime) => `
  d.dispute_id,
  d.dispute_reference,
  d.legacy_dispute_reference,
  d.reported_tracking_number,
  d.reported_courier_name,
  to_char(d.reported_delivery_date, 'YYYY-MM-DD') AS reported_delivery_date,
  d.reporter_unit_reference,
  d.parcel_id,
  d.resident_user_id,
  d.issue_type,
  d.summary,
  d.description,
  d.status,
  d.assigned_staff_user_id,
  d.primary_handler_user_id,
  d.investigation_admin_user_id,
  ${issueCollaboratorsSelect},
  d.guard_response,
  d.admin_resolution_notes,
  d.resolved_at,
  d.resolved_by_user_id,
  (SELECT dm.message FROM dispute_messages dm WHERE dm.dispute_id = d.dispute_id AND dm.is_resolution ORDER BY dm.resolution_cycle DESC LIMIT 1) AS resolution_response,
  d.deleted_at,
  d.created_at,
  d.updated_at,
  ${activityTime} AS latest_activity_at,
  (SELECT COUNT(*)::integer FROM dispute_evidence de WHERE de.dispute_id = d.dispute_id) AS evidence_count,
  ${issueMessagesSelect(viewer)},
  COALESCE(p.tracking_number, d.reported_tracking_number) AS tracking_number,
  room.name AS parcel_room_name,
  p.status AS parcel_status,
  p.collection_deadline,
  p.collected_at AS parcel_collected_at,
  p.created_at AS parcel_created_at,
  COALESCE(c.courier_name, d.reported_courier_name) AS courier_name,
  COALESCE(c.courier_code, reported_courier.courier_code) AS courier_code,
  COALESCE(c.badge_color, reported_courier.badge_color) AS courier_badge_color,
  u.unit_id,
  COALESCE(d.reporter_unit_reference, u.full_unit_code) AS full_unit_code,
  resident.first_name AS resident_first_name,
  resident.last_name AS resident_last_name,
  resident.email AS resident_email,
  CASE WHEN resident.status = 'ACTIVE' THEN resident.profile_photo_updated_at END AS resident_photo_updated_at,
  assigned.first_name AS assigned_first_name,
  assigned.last_name AS assigned_last_name,
  assigned.role AS assigned_role,
  resolver.first_name AS resolver_first_name,
  resolver.last_name AS resolver_last_name,
  resolver.role AS resolver_role
`;

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value || ""
  );
}

function normalizeText(value, maximum = 4000) {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

function normalizeEnum(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function toPositiveInteger(value, fallback, maximum) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

function displayName(firstName, lastName) {
  return [firstName, lastName].filter(Boolean).join(" ") || null;
}

function normalizeParcelStatus(status) {
  return status === "PENDING" ? "PENDING_COLLECTION" : status;
}

function toSafeDispute(row, { includePrivateStaffFields = false } = {}) {
  const firstHandler = (row.collaborators || []).find(person => person.joined_at);
  const dispute = {
    dispute_id: row.dispute_id,
    dispute_reference: row.dispute_reference,
    issue_id: row.dispute_id,
    issue_reference: row.dispute_reference,
    reported_tracking_number: row.reported_tracking_number,
    reported_courier_name: row.reported_courier_name,
    reported_delivery_date: row.reported_delivery_date,
    summary: row.summary,
    issue_type: row.issue_type,
    description: row.description,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    latest_activity_at: row.latest_activity_at || row.updated_at,
    evidence_count: Number(row.evidence_count || 0),
    resolved_at: row.resolved_at,
    resolution_response: row.status === 'RESOLVED' ? row.resolution_response || null : null,
    parcel: {
      parcel_id: row.parcel_id,
      is_registered: Boolean(row.parcel_id),
      tracking_number: row.tracking_number || 'Not provided',
      parcel_room_name: row.parcel_room_name,
      status: normalizeParcelStatus(row.parcel_status),
      courier_name: row.courier_name || 'Not provided',
      courier_code: row.courier_code,
      badge_color: row.courier_badge_color,
      unit_full_code: row.full_unit_code,
      collection_deadline: row.collection_deadline,
      collected_at: row.parcel_collected_at,
      created_at: row.parcel_created_at
    },
    resolved_by: includePrivateStaffFields && row.resolved_by_user_id
      ? {
          user_id: row.resolved_by_user_id,
          name: displayName(row.resolver_first_name, row.resolver_last_name),
          role: row.resolver_role
        }
      : null
  };

  if (includePrivateStaffFields) {
    dispute.assigned_handler = firstHandler ? { user_id: firstHandler.user_id, name: firstHandler.name, role: firstHandler.role, profile_photo_updated_at: firstHandler.profile_photo_updated_at } : null;
    dispute.primary_handler_user_id = row.primary_handler_user_id;
    dispute.investigation_admin_user_id = row.investigation_admin_user_id;
    dispute.guard_response = row.guard_response;
    dispute.admin_resolution_notes = row.admin_resolution_notes;
    dispute.message_counts = {
      staff: Number(row.message_counts?.staff || 0),
      resident: Number(row.message_counts?.resident || 0),
      resident_unread: Number(row.message_counts?.resident_unread || 0)
    };
    dispute.collaborators = row.collaborators || [];
    dispute.handlers = dispute.collaborators.filter(person => person.joined_at);
    dispute.handler_limit = 5;
    dispute.occupied_handler_slots = dispute.collaborators.length;
    dispute.staff_mention_count = Number(row.staff_mention_count || 0);
    dispute.unread_staff_mention_count = Number(row.unread_staff_mention_count || 0);
    dispute.resident_awaiting_reply = row.status !== 'RESOLVED' && row.resident_awaiting_reply === true;
    dispute.resident = {
      user_id: row.resident_user_id,
      name: displayName(row.resident_first_name, row.resident_last_name),
      unit_full_code: row.full_unit_code,
      profile_photo_updated_at: row.resident_photo_updated_at,
      avatar_initial: residentAvatarInitial(row.resident_email)
    };
  }

  return dispute;
}

function canAccessDispute(requester, row) {
  if (requester?.role === "RESIDENT") {
    return row.resident_user_id === requester.user_id;
  }

  return STAFF_ROLES.has(requester?.role);
}

async function getDisputeRow(disputeId, client = pool, { lock = false, viewerId = null, publicActivity = false } = {}) {
  const result = await client.query(
    `
      SELECT ${disputeSelect('$2::uuid', publicActivity ? 'COALESCE(resident_update.event_at, d.created_at)' : undefined)}
      FROM disputes d
      ${publicActivity ? residentIssueUpdateJoin : ''}
      LEFT JOIN parcels p ON p.parcel_id = d.parcel_id
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      ${disputeCourierJoins}
      LEFT JOIN units u ON u.unit_id = p.unit_id
      INNER JOIN users resident ON resident.user_id = d.resident_user_id
      LEFT JOIN users assigned ON assigned.user_id = d.assigned_staff_user_id
      LEFT JOIN users resolver ON resolver.user_id = d.resolved_by_user_id
      WHERE d.dispute_id = $1
        AND d.deleted_at IS NULL
      ${lock ? "FOR UPDATE OF d" : ""}
    `,
    [disputeId, viewerId]
  );

  return result.rows[0] || null;
}

async function persistRecipientNotifications({
  client,
  recipientIds,
  dispute,
  title,
  message,
  copy,
  pushVariant,
  eventKey,
  staffOnly = false,
  threadKey = null,
  threadCopy = null
}) {
  const envelopes = [];
  if (staffOnly) {
    const active = await client.query(`SELECT user_id FROM users WHERE user_id = ANY($1::uuid[])
      AND role IN ('ADMIN', 'GUARD') AND status = 'ACTIVE' ORDER BY user_id FOR SHARE`, [recipientIds]);
    recipientIds = active.rows.map(person => person.user_id);
  }

  for (const recipientUserId of recipientIds) {
    const envelope = await persistNotification({
      client,
      recipientUserId,
      type: "DISPUTE_UPDATED",
      title: copy?.title ?? title,
      message: copy?.message ?? message,
      pushVariant,
      relatedParcelId: dispute.parcel_id,
      relatedDisputeId: dispute.dispute_id,
      deduplicationKey: `dispute:${dispute.dispute_id}:${eventKey}:${recipientUserId}`,
      threadKey,
      threadCopy
    });

    if (envelope) {
      envelopes.push(envelope);
    }
  }

  return envelopes;
}

async function deliverNotifications(envelopes) {
  await Promise.all(envelopes.map((envelope) => deliverPersistedNotification(envelope)));
}

// Notifications are saved before COMMIT; sending them (socket, push, email) can take seconds,
// so it runs after the response instead of delaying the user's action.
function deliverNotificationsInBackground(envelopes, context) {
  if (!envelopes?.length) return;
  void deliverNotifications(envelopes).catch(error => console.error(`Unable to deliver ${context} notifications`, error));
}

async function emitDisputeChanged(disputeId, action, residentId = null) {
  try {
    const recipients = await pool.query(
      `
        SELECT user_id
        FROM users
        WHERE role IN ('GUARD', 'ADMIN')
          AND status = 'ACTIVE'
        ORDER BY user_id
      `
    );
    const payload = {
      dispute_id: disputeId,
      action,
      occurred_at: new Date().toISOString()
    };

    recipients.rows.forEach((recipient) => {
      emitToUser(recipient.user_id, "dispute:changed", payload);
    });
    if (residentId) emitToUser(residentId, "dispute:changed", payload);
  } catch (error) {
    console.error(`Unable to emit issue realtime update for ${disputeId}.`);
  }
}

export async function listEligibleDisputeParcels({ requester, filters = {} }) {
  if (requester?.role !== "RESIDENT" || !requester.user_id) {
    return { error: "FORBIDDEN" };
  }

  return listEligibleParcelsForResident(requester.user_id, filters);
}

export async function listIssueReportResidents({ requester, filters = {} }) {
  if (!['ADMIN', 'GUARD'].includes(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  const page = toPositiveInteger(filters.page, 1, 100000);
  const limit = toPositiveInteger(filters.limit, 20, 100);
  const search = normalizeText(filters.search, 254);
  const result = await pool.query(`SELECT u.user_id, u.first_name, u.last_name, u.email, u.role, u.status,
    u.profile_photo_updated_at, unit.unit_id, unit.full_unit_code, COUNT(*) OVER() AS total_count
    FROM users u INNER JOIN units unit ON unit.unit_id = u.unit_id
    WHERE u.role = 'RESIDENT' AND u.status = 'ACTIVE'
      AND ($1 = '' OR strpos(lower(u.email), lower($1)) > 0 OR strpos(lower(unit.full_unit_code), lower($1)) > 0)
    ORDER BY unit.full_unit_code, u.email, u.user_id LIMIT $2 OFFSET $3`, [search, limit, (page - 1) * limit]);
  const total = Number(result.rows[0]?.total_count || 0);
  return {
    residents: result.rows.map(({ user_id, first_name, last_name, email, role, status, unit_id, full_unit_code, profile_photo_updated_at }) => ({
      user_id, first_name, last_name, email, role, status, profile_photo_updated_at, unit: { unit_id, full_unit_code }
    })),
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) }
  };
}

export async function getIssueReportResidentPhoto({ requester, userId }) {
  if (!['ADMIN', 'GUARD'].includes(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  if (!isUuid(userId)) return { error: 'DISPUTE_NOT_FOUND' };
  const { rows: [photo] } = await pool.query(`SELECT u.profile_photo, u.profile_photo_type
    FROM users u INNER JOIN units unit ON unit.unit_id = u.unit_id
    WHERE u.user_id = $1 AND u.role = 'RESIDENT' AND u.status = 'ACTIVE'`, [userId]);
  if (!photo?.profile_photo || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.profile_photo_type)) return { error: 'REPORT_RECIPIENT_PHOTO_NOT_FOUND' };
  return { photo };
}

export async function listStaffIssueParcels({ requester, filters = {} }) {
  if (!['ADMIN', 'GUARD'].includes(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  if (typeof filters.resident_user_id !== 'string' || !isUuid(filters.resident_user_id)) return { error: 'INVALID_REPORT_RESIDENT' };
  return listEligibleParcelsForResident(filters.resident_user_id, filters, true);
}

async function listEligibleParcelsForResident(residentUserId, filters, onBehalf = false) {
  const identity = await getActiveResidentUnit(residentUserId);
  if (!identity) return { error: onBehalf ? 'REPORT_RESIDENT_NOT_FOUND' : 'FORBIDDEN' };

  const page = toPositiveInteger(filters.page, 1, 100000);
  const limit = toPositiveInteger(filters.limit, 20, 100);
  const search = normalizeText(filters.search, 120);
  const exactTracking = normalizeText(filters.tracking_number, 120);
  const offset = (page - 1) * limit;
  const result = await pool.query(
    `
      SELECT
        p.parcel_id,
        p.tracking_number,
        p.status,
        p.collection_deadline,
        p.collected_at,
        p.created_at,
        c.courier_name,
        c.courier_code,
        c.badge_color,
        room.name AS parcel_room_name,
        u.full_unit_code,
        COUNT(*) OVER() AS total_count
      FROM parcels p
      INNER JOIN courier_companies c ON c.courier_id = p.courier_id
      INNER JOIN units u ON u.unit_id = p.unit_id
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      WHERE p.unit_id = $1
        AND p.resident_user_id = $6
        AND p.deleted_at IS NULL
        AND p.status IN ('PENDING_COLLECTION', 'COLLECTED')
        AND ($5 = '' OR lower(p.tracking_number) = lower($5))
        AND (
          $2 = ''
          OR p.tracking_number ILIKE '%' || $2 || '%'
          OR c.courier_name ILIKE '%' || $2 || '%'
          OR c.courier_code ILIKE '%' || $2 || '%'
        )
      ORDER BY p.created_at DESC, p.parcel_id DESC
      LIMIT $3 OFFSET $4
    `,
    [identity.unit_id, search, limit, offset, exactTracking, residentUserId]
  );
  const total = Number(result.rows[0]?.total_count || 0);

  return {
    parcels: result.rows.map((row) => ({
      parcel_id: row.parcel_id,
      tracking_number: row.tracking_number,
      courier_name: row.courier_name,
      courier_code: row.courier_code,
      badge_color: row.badge_color,
      parcel_room_name: row.parcel_room_name,
      unit_full_code: row.full_unit_code,
      status: normalizeParcelStatus(row.status),
      is_overdue: normalizeParcelStatus(row.status) === "PENDING_COLLECTION"
        && row.collection_deadline
        && new Date(row.collection_deadline).getTime() < Date.now(),
      collection_deadline: row.collection_deadline,
      collected_at: row.collected_at,
      created_at: row.created_at
    })),
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit)
    }
  };
}

export async function listIssueCouriers({ requester }) {
  if (!['RESIDENT', 'ADMIN', 'GUARD'].includes(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  if (requester.role === 'RESIDENT' && !await getActiveResidentUnit(requester.user_id)) return { error: 'FORBIDDEN' };
  const result = await listActiveCouriers();
  return { couriers: result.couriers.map(({ courier_id, courier_name, courier_code, badge_color }) => ({ courier_id, courier_name, courier_code, badge_color })) };
}

export async function checkIssueTrackingNumber({ requester, trackingNumber }) {
  if (!['RESIDENT', 'ADMIN', 'GUARD'].includes(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  if (typeof trackingNumber !== 'string' || !trackingNumber.trim() || trackingNumber.trim().length > 120 || /[\x00-\x1f\x7f]/.test(trackingNumber)) return { error: 'INVALID_TRACKING_LOOKUP' };
  if (requester.role === 'RESIDENT' && !await getActiveResidentUnit(requester.user_id)) return { error: 'FORBIDDEN' };
  const result = await pool.query(`SELECT EXISTS (
    SELECT 1 FROM parcels WHERE lower(tracking_number) = lower($1) AND deleted_at IS NULL
  ) AS registered`, [trackingNumber.trim()]);
  return { registered: result.rows[0].registered };
}

export async function createDispute({ requester, input, files = [] }) {
  if (requester?.role !== "RESIDENT" || !requester.user_id) {
    return { error: "FORBIDDEN" };
  }

  return createIssueReport({ requester, input, files, residentUserId: requester.user_id });
}

export async function createStaffIssue({ requester, input, files = [] }) {
  if (!['ADMIN', 'GUARD'].includes(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  if (typeof input?.resident_user_id !== 'string' || !isUuid(input.resident_user_id)) return { error: 'INVALID_REPORT_RESIDENT' };
  return createIssueReport({ requester, input, files, residentUserId: input.resident_user_id, onBehalf: true });
}

async function createIssueReport({ requester, input, files, residentUserId, onBehalf = false }) {

  const validated = validateCreateIssue(input);
  if (validated.error) return validated;
  const expectedDraftVersion = input.draft_version === undefined ? undefined : parseDraftVersion(input.draft_version);
  if (expectedDraftVersion === null) return { error: 'INVALID_DRAFT_VERSION' };
  const { parcel_id: parcelId, issue_type: issueType, description, summary, reported_courier_id: courierId, ...reported } = validated.value;
  if (!Array.isArray(files) || files.length > 3) return { error: "EVIDENCE_LIMIT" };

  const client = await pool.connect();
  let transactionOpen = false;
  let envelopes = [];

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const lockedDraft = onBehalf
      ? await lockStaffIssueDraft(client, requester.user_id)
      : await lockResidentIssueDraft(client, residentUserId);
    if (!lockedDraft?.identity) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: 'FORBIDDEN' };
    }
    const { row: draftRow } = lockedDraft;
    const identity = onBehalf ? await getActiveResidentUnit(residentUserId, client, { lock: true }) : lockedDraft.identity;
    if (!identity) {
      await client.query('ROLLBACK'); transactionOpen = false;
      return { error: 'REPORT_RESIDENT_NOT_FOUND' };
    }
    if (expectedDraftVersion !== undefined && expectedDraftVersion !== draftRow.version) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return { error: 'DRAFT_VERSION_CONFLICT', draft_version: draftRow.version };
    }
    if (issueType === 'PARCEL_NOT_IN_SYSTEM') {
      if (courierId !== 'OTHER') {
        const courier = await getActiveCourierById(courierId, client);
        if (!courier) {
          await client.query('ROLLBACK'); transactionOpen = false;
          return { error: 'INVALID_REPORTED_COURIER' };
        }
        reported.reported_courier_name = courier.courier_name;
      }
      const duplicate = await client.query(`SELECT 1 FROM parcels
        WHERE lower(tracking_number) = lower($1) AND deleted_at IS NULL
        LIMIT 1 FOR SHARE`, [reported.reported_tracking_number]);
      if (duplicate.rows.length) {
        await client.query('ROLLBACK'); transactionOpen = false;
        return { error: 'PARCEL_ALREADY_REGISTERED' };
      }
    }
    const parcelResult = parcelId ? await client.query(
      `
        SELECT
          p.parcel_id,
          p.tracking_number,
          p.unit_id,
          p.status,
          c.courier_name
        FROM parcels p
        INNER JOIN courier_companies c ON c.courier_id = p.courier_id
        WHERE p.parcel_id = $1
          AND p.unit_id = $2
          AND p.resident_user_id = $3
          AND p.deleted_at IS NULL
          AND p.status IN ('PENDING_COLLECTION', 'COLLECTED')
        FOR UPDATE OF p
      `,
      [parcelId, identity.unit_id, residentUserId]
    ) : { rows: [] };
    const parcel = parcelResult.rows[0];

    if (parcelId && !parcel) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "PARCEL_NOT_FOUND" };
    }

    const insertResult = await client.query(
      `
        INSERT INTO disputes (parcel_id, resident_user_id, issue_type, description,
          reported_tracking_number, reported_courier_name, reported_delivery_date, reporter_unit_id, reporter_unit_reference, summary)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *
      `,
      [parcel?.parcel_id || null, residentUserId, issueType, description, reported.reported_tracking_number,
        reported.reported_courier_name, reported.reported_delivery_date, identity.unit_id, identity.full_unit_code, summary]
    );
    const dispute = {
      ...insertResult.rows[0],
      tracking_number: parcel?.tracking_number || reported.reported_tracking_number,
      courier_name: parcel?.courier_name || reported.reported_courier_name
    };

    for (const file of files) {
      await client.query(
        `
          INSERT INTO dispute_evidence (
            dispute_id,
            stored_filename,
            original_filename,
            mime_type,
            file_size
          )
          VALUES ($1, $2, $3, $4, $5)
        `,
        [dispute.dispute_id, file.filename, file.originalname, file.mimetype, file.size]
      );
    }

    await client.query(
      `
        INSERT INTO dispute_status_history (
          dispute_id,
          previous_status,
          new_status,
          actor_user_id,
          note
        )
        VALUES ($1, NULL, 'OPEN', $2, $3)
      `,
      [dispute.dispute_id, requester.user_id, onBehalf ? `${requester.role === 'ADMIN' ? 'Admin' : 'Guard'} reported issue on behalf of the resident.` : 'Resident reported issue.']
    );

    await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.DISPUTE_RAISED,
      entityType: "DISPUTE",
      entityId: dispute.dispute_id,
      entityReference: dispute.dispute_reference,
      description: `Issue ${dispute.dispute_reference} was reported${onBehalf ? ` by ${requester.role === 'ADMIN' ? 'an Admin' : 'a Guard'} on behalf of the resident` : ''}${parcel ? ` for parcel ${parcel.tracking_number}` : ' without a registered parcel'}.`,
      metadata: {
        dispute_reference: dispute.dispute_reference,
        parcel_id: parcel?.parcel_id || null,
        tracking_number: dispute.tracking_number,
        courier: dispute.courier_name,
        unit: identity.full_unit_code,
        issue_type: issueType,
        status: "OPEN",
        ...(onBehalf ? { reported_on_behalf: true, resident_user_id: residentUserId } : {})
      }
    });

    const guardsResult = await client.query(
      `
        SELECT user_id
        FROM users
        WHERE role = 'GUARD'
          AND status = 'ACTIVE'
        ORDER BY user_id
      `
    );
    envelopes = await persistRecipientNotifications({
      client,
      recipientIds: guardsResult.rows.map((row) => row.user_id),
      dispute,
      title: "New issue raised",
      message: `Issue ${dispute.dispute_reference} requires Guard review.`,
      copy: { title: `New issue: ${disputeIssueLabel(issueType)}`,
        message: `Issue ${dispute.dispute_reference} (${disputeIssueLabel(issueType)}) was submitted for unit ${identity.full_unit_code} and is waiting for review.` },
      pushVariant: 'ISSUE_REPORTED',
      eventKey: "opened"
    });
    if (onBehalf) envelopes.push(...await persistRecipientNotifications({
      client, recipientIds: [residentUserId], dispute, title: 'Issue submitted on your behalf',
      message: `Management submitted issue ${dispute.dispute_reference} on your behalf. Its status is Submitted.`,
      copy: { message: `Management submitted issue ${dispute.dispute_reference} for your unit. You can follow its progress on the Issues page.` },
      pushVariant: 'ISSUE_ON_BEHALF', eventKey: 'reported-on-behalf'
    }));

    const draftVersion = await clearLockedIssueDraft(client, requester.user_id);
    await client.query("COMMIT");
    transactionOpen = false;
    await removeDraftEvidence(draftRow.evidence);
    deliverNotificationsInBackground(envelopes, 'issue report');
    await emitDisputeChanged(dispute.dispute_id, "CREATED");

    const created = await getDisputeRow(dispute.dispute_id);
    return {
      message: "Issue submitted successfully.",
      dispute: toSafeDispute(created, { includePrivateStaffFields: onBehalf }),
      evidence_count: files.length,
      draft_version: draftVersion
    };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listDisputes({ requester, filters = {} }) {
  if (!requester?.user_id || !["RESIDENT", "GUARD", "ADMIN"].includes(requester.role)) {
    return { error: "FORBIDDEN" };
  }

  const status = normalizeEnum(filters.status);
  const issueType = normalizeEnum(filters.issue_type);
  const search = normalizeText(filters.search, 120);
  const assignment = normalizeEnum(filters.assignment);
  const namedHandler = typeof filters.assignment === 'string' && isUuid(assignment);
  const resident = requester.role === 'RESIDENT';
  const openOverWeek = filters.open_over_week === 'true';
  if (filters.open_over_week !== undefined && !openOverWeek) return { error: 'INVALID_ISSUE_AGE_FILTER' };
  if (openOverWeek && resident) return { error: 'FORBIDDEN' };
  const reviewGroup = resident && status === 'IN_REVIEW';
  const sort = normalizeEnum(filters.sort) || (resident ? 'NEWEST' : 'LATEST_ACTIVITY');
  const page = toPositiveInteger(filters.page, 1, 100000);
  const limit = toPositiveInteger(filters.limit, 20, 100);
  const offset = (page - 1) * limit;

  if (status && !STATUS_SET.has(status) && !reviewGroup) return { error: "INVALID_STATUS" };
  if (issueType && !ISSUE_TYPE_SET.has(issueType)) return { error: "INVALID_ISSUE_TYPE" };
  if (assignment && !namedHandler && !["MINE", "UNREAD_MENTIONS", "UNASSIGNED", "INVITED"].includes(assignment)) {
    return { error: "INVALID_ASSIGNMENT_FILTER" };
  }
  if (!["NEWEST", "OLDEST", "LATEST_ACTIVITY", ...(resident ? ['RECENTLY_UPDATED', 'OLDEST_UPDATED', 'UNREAD_FIRST'] : ['OLDEST_ACTIVITY'])].includes(sort)) {
    return { error: "INVALID_SORT" };
  }
  const createdFrom = filters.created_from, createdTo = filters.created_to;
  const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if ((createdFrom !== undefined || createdTo !== undefined)
    && (!validDay(createdFrom) || !validDay(createdTo) || createdFrom > createdTo
      || Date.parse(createdTo) - Date.parse(createdFrom) > 366 * 86400000)) return { error: 'INVALID_DATE_RANGE' };

  const params = [];
  const where = ["d.deleted_at IS NULL"];
  if (openOverWeek) where.push(issueOpenOverWeek);
  if (createdFrom !== undefined) {
    params.push(createdFrom, createdTo);
    where.push(`d.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`);
    where.push(`d.created_at < (($2::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Kuala_Lumpur')`);
  }
  if (requester.role === "RESIDENT") {
    params.push(requester.user_id);
    where.push(`d.resident_user_id = $${params.length}`);
  }
  if (reviewGroup) {
    params.push(['IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN']);
    where.push(`d.status::text = ANY($${params.length}::text[])`);
  } else if (status) {
    params.push(status);
    where.push(`d.status = $${params.length}`);
  }
  if (issueType) {
    params.push(issueType);
    where.push(`d.issue_type = $${params.length}`);
  }
  if (search) {
    params.push(resident ? search.replace(/[\\%_]/g, '\\$&') : search);
    const index = params.length;
    const categoryQuery = search.toLowerCase();
    const categoryCodes = issueCategories.filter(({ label }) => label.toLowerCase().includes(categoryQuery)).map(({ value }) => value);
    let categoryMatch = '';
    if (categoryCodes.length) {
      params.push(categoryCodes);
      categoryMatch = `OR d.issue_type::text = ANY($${params.length}::text[])`;
    }
    where.push(resident ? `(
      d.dispute_reference ILIKE '%' || $${index} || '%'
      OR d.legacy_dispute_reference ILIKE '%' || $${index} || '%'
      OR d.reported_tracking_number ILIKE '%' || $${index} || '%'
      OR p.tracking_number ILIKE '%' || $${index} || '%'
      OR COALESCE(c.courier_name, d.reported_courier_name) ILIKE '%' || $${index} || '%'
      OR d.summary ILIKE '%' || $${index} || '%'
      ${categoryMatch}
    )` : `(
      d.dispute_reference ILIKE '%' || $${index} || '%'
      OR d.legacy_dispute_reference ILIKE '%' || $${index} || '%'
      OR d.reported_tracking_number ILIKE '%' || $${index} || '%'
      OR d.reported_courier_name ILIKE '%' || $${index} || '%'
      OR d.reporter_unit_reference ILIKE '%' || $${index} || '%'
      OR p.tracking_number ILIKE '%' || $${index} || '%'
      OR c.courier_name ILIKE '%' || $${index} || '%'
      OR c.courier_code ILIKE '%' || $${index} || '%'
      OR u.full_unit_code ILIKE '%' || $${index} || '%'
      OR room.name ILIKE '%' || $${index} || '%'
      OR (d.issue_type = 'OTHER' AND d.summary ILIKE '%' || $${index} || '%')
      ${categoryMatch}
    )`);
  }
  if (assignment === "MINE" || namedHandler) {
    if (!STAFF_ROLES.has(requester.role)) return { error: "FORBIDDEN" };
    params.push(namedHandler ? assignment.toLowerCase() : requester.user_id);
    where.push(issueHandledBy(`$${params.length}`));
  } else if (assignment === "UNREAD_MENTIONS") {
    if (!STAFF_ROLES.has(requester.role)) return { error: "FORBIDDEN" };
    params.push(requester.user_id);
    where.push(issueUnreadMentionsViewer(`$${params.length}`));
  } else if (assignment === "UNASSIGNED") {
    if (!STAFF_ROLES.has(requester.role)) return { error: "FORBIDDEN" };
    where.push(issueUnassigned);
  } else if (assignment === 'INVITED') {
    if (!STAFF_ROLES.has(requester.role)) return { error: 'FORBIDDEN' };
    params.push(requester.user_id);
    where.push(`d.status <> 'RESOLVED' AND EXISTS (SELECT 1 FROM dispute_collaborators dc WHERE dc.dispute_id = d.dispute_id
      AND dc.user_id = $${params.length} AND dc.joined_at IS NULL AND dc.ended_at IS NULL)`);
  }
  const orderBy = {
    NEWEST: "d.created_at DESC, d.dispute_id DESC",
    OLDEST: "d.created_at ASC, d.dispute_id ASC",
    LATEST_ACTIVITY: "latest_activity_at DESC, d.dispute_id DESC",
    OLDEST_ACTIVITY: "latest_activity_at ASC, d.dispute_id ASC",
    RECENTLY_UPDATED: "latest_activity_at DESC, d.dispute_id DESC",
    UNREAD_FIRST: "(resident_unread.total > 0) DESC, latest_activity_at DESC, d.dispute_id DESC",
    OLDEST_UPDATED: "latest_activity_at ASC, d.dispute_id ASC"
  }[sort];
  params.push(limit, offset);
  const limitIndex = params.length - 1;
  const offsetIndex = params.length;
  const viewerParameter = STAFF_ROLES.has(requester.role) ? `$${params.push(requester.user_id)}::uuid` : 'NULL::uuid';
  const result = await pool.query(
    `
      SELECT ${disputeSelect(viewerParameter, resident ? 'COALESCE(resident_update.event_at, d.created_at)' : undefined)},
        ${resident ? `COALESCE(resident_update.kind, 'REPORTED') AS resident_update_kind,
          CASE WHEN resident_update.kind = 'STAFF_REPLY' THEN (
            SELECT COUNT(*)::integer FROM dispute_messages reply
            WHERE reply.dispute_id = d.dispute_id AND reply.sender_user_id <> d.resident_user_id
              AND NOT reply.is_internal AND NOT reply.is_resolution
          ) END AS resident_reply_count,
          resident_unread.total AS unread_staff_reply_count,` : ''}
        ${!resident ? `COUNT(*) FILTER (WHERE ${issueUnassigned}) OVER() AS unassigned_count,` : ''}
        COUNT(*) OVER() AS total_count
      FROM disputes d
      ${resident ? `${residentIssueUpdateJoin}
        CROSS JOIN LATERAL (SELECT COUNT(*)::integer AS total FROM dispute_messages reply
            JOIN users sender ON sender.user_id = reply.sender_user_id
            WHERE reply.dispute_id = d.dispute_id AND sender.role IN ('ADMIN', 'GUARD')
              AND NOT reply.is_internal AND NOT reply.is_resolution
              AND NOT EXISTS (
                SELECT 1 FROM dispute_message_reads receipt
                WHERE receipt.message_id = reply.message_id AND receipt.user_id = d.resident_user_id
              )
        ) resident_unread` : ''}
      LEFT JOIN parcels p ON p.parcel_id = d.parcel_id
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      ${disputeCourierJoins}
      LEFT JOIN units u ON u.unit_id = p.unit_id
      INNER JOIN users resident ON resident.user_id = d.resident_user_id
      LEFT JOIN users assigned ON assigned.user_id = d.assigned_staff_user_id
      LEFT JOIN users resolver ON resolver.user_id = d.resolved_by_user_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY ${orderBy}
      LIMIT $${limitIndex} OFFSET $${offsetIndex}
    `,
    params
  );
  const total = Number(result.rows[0]?.total_count || 0);

  return {
    disputes: result.rows.map((row) => ({
      ...toSafeDispute(row, { includePrivateStaffFields: !resident }),
      ...(resident && { has_unread_staff_reply: Number(row.unread_staff_reply_count) > 0, unread_staff_reply_count: Number(row.unread_staff_reply_count || 0), latest_update: {
        kind: row.resident_update_kind,
        at: row.latest_activity_at,
        ...(row.resident_update_kind === 'STAFF_REPLY' && { reply_count: Number(row.resident_reply_count) })
      } })
    })),
    pagination: {
      page,
      limit,
      total,
      ...(!resident && { unassigned: Number(result.rows[0]?.unassigned_count || 0) }),
      total_pages: Math.ceil(total / limit)
    }
  };
}

export async function getDispute({ requester, disputeId }) {
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const row = await getDisputeRow(disputeId, pool, { viewerId: requester.user_id, publicActivity: requester.role === 'RESIDENT' });

  if (!row || !canAccessDispute(requester, row)) return { error: "DISPUTE_NOT_FOUND" };
  const evidenceResult = await pool.query(
    `
      SELECT evidence_id, original_filename, mime_type, file_size, uploaded_at
      FROM dispute_evidence
      WHERE dispute_id = $1
      ORDER BY uploaded_at ASC, evidence_id ASC
    `,
    [disputeId]
  );

  return {
    dispute: {
      ...toSafeDispute(row, { includePrivateStaffFields: STAFF_ROLES.has(requester.role) }),
      evidence: evidenceResult.rows.map((evidence) => ({
        ...evidence,
        url: `/api/issues/${disputeId}/evidence/${evidence.evidence_id}`
      }))
    }
  };
}

export async function getDisputeHistory({ requester, disputeId }) {
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const row = await getDisputeRow(disputeId);

  if (!row || !canAccessDispute(requester, row)) return { error: "DISPUTE_NOT_FOUND" };
  const result = await pool.query(
    `
      SELECT
        history.history_id,
        history.previous_status,
        history.new_status,
        history.note,
        history.action,
        history.reason,
        history.subject_user_id,
        subject.first_name AS subject_first_name,
        subject.last_name AS subject_last_name,
        related.first_name AS related_first_name,
        related.last_name AS related_last_name,
        history.created_at,
        actor.user_id AS actor_user_id,
        actor.first_name,
        actor.last_name,
        actor.email AS actor_email,
        actor.role AS actor_role,
        CASE WHEN actor.status = 'ACTIVE' THEN actor.profile_photo_updated_at END AS actor_photo_updated_at
      FROM dispute_status_history history
      LEFT JOIN users actor ON actor.user_id = history.actor_user_id
      LEFT JOIN users subject ON subject.user_id = history.subject_user_id
      LEFT JOIN users related ON related.user_id = history.related_user_id
      WHERE history.dispute_id = $1
      ORDER BY history.created_at ASC, history.history_id ASC
    `,
    [disputeId]
  );

  return {
    history: result.rows.filter(event => requester.role !== 'RESIDENT' || event.previous_status !== event.new_status
      || event.actor_user_id === requester.user_id).map((event) => ({
      history_id: event.history_id,
      previous_status: event.previous_status,
      new_status: event.new_status,
      note: requester.role === 'RESIDENT' && event.actor_role !== 'RESIDENT'
        ? (event.new_status === 'RESOLVED' ? 'Issue closed.' : event.new_status === 'OPEN' ? 'Issue reported.' : 'Your issue is In Review.')
        : ({ 'Resident submitted dispute.': 'Resident reported issue.', 'Resident updated dispute details.': 'Resident updated issue details.' })[event.note] || event.note,
      action: event.action,
      reason: requester.role === 'RESIDENT' ? null : event.reason,
      subject_user_id: requester.role === 'RESIDENT' ? null : event.subject_user_id,
      // Current names, so notes that mention another staff member follow later renames.
      subject_name: requester.role === 'RESIDENT' ? null : displayName(event.subject_first_name, event.subject_last_name) || null,
      related_name: requester.role === 'RESIDENT' ? null : displayName(event.related_first_name, event.related_last_name) || null,
      created_at: event.created_at,
      actor: event.actor_user_id && (requester.role !== 'RESIDENT' || event.actor_role === 'RESIDENT')
        ? {
            user_id: event.actor_user_id,
            name: displayName(event.first_name, event.last_name),
            role: event.actor_role,
            ...(STAFF_ROLES.has(requester.role) && {
              profile_photo_updated_at: event.actor_photo_updated_at,
              ...(event.actor_role === 'RESIDENT' && { avatar_initial: residentAvatarInitial(event.actor_email) })
            })
          }
        : null
    }))
  };
}

export async function getDisputeEvidenceFile({ requester, disputeId, evidenceId }) {
  if (!isUuid(disputeId) || !isUuid(evidenceId)) return { error: "INVALID_EVIDENCE_ID" };
  const row = await getDisputeRow(disputeId);

  if (!row || !canAccessDispute(requester, row)) return { error: "EVIDENCE_NOT_FOUND" };
  const result = await pool.query(
    `
      SELECT stored_filename, original_filename, mime_type
      FROM dispute_evidence
      WHERE evidence_id = $1
        AND dispute_id = $2
      LIMIT 1
    `,
    [evidenceId, disputeId]
  );

  return result.rows[0]
    ? { evidence: result.rows[0] }
    : { error: "EVIDENCE_NOT_FOUND" };
}

function normalizeEvidenceIds(value) {
  if (value === undefined) return null;

  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return undefined;
    }
  }

  if (!Array.isArray(parsed) || parsed.some((item) => !isUuid(item))) {
    return undefined;
  }

  return [...new Set(parsed)];
}

export async function updateResidentDispute({ requester, disputeId, input, files = [] }) {
  if (requester?.role !== "RESIDENT") return { error: "FORBIDDEN" };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };

  const issueType = normalizeEnum(input?.issue_type);
  const description = normalizeText(input?.description, 4001);
  const keptEvidenceIds = normalizeEvidenceIds(input?.kept_evidence_ids);
  const reported = validateReportedParcel(input);
  if (reported.error) return reported;

  if (!ISSUE_TYPE_SET.has(issueType)) return { error: "INVALID_ISSUE_TYPE" };
  if (!description || description.length > 4000) {
    return { error: "INVALID_DESCRIPTION" };
  }
  if (keptEvidenceIds === undefined) return { error: "INVALID_EVIDENCE_SELECTION" };
  if (!Array.isArray(files) || files.length > 3) return { error: "EVIDENCE_LIMIT" };

  const client = await pool.connect();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const current = await getDisputeRow(disputeId, client, { lock: true });

    if (!current || current.resident_user_id !== requester.user_id) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "DISPUTE_NOT_FOUND" };
    }
    if (current.status !== "OPEN") {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "DISPUTE_NOT_OPEN" };
    }

    if (!canChangeResidentIssueCategory(current.issue_type, issueType)) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: 'ISSUE_CATEGORY_CHANGE_NOT_ALLOWED' };
    }

    const summary = Object.hasOwn(input, 'summary') ? (typeof input.summary === 'string' ? input.summary.trim() : '') : current.summary;
    if (issueType === 'OTHER' && ((Object.hasOwn(input, 'summary') && !summary) || (summary && (summary.length > 60 || /[\x00-\x1f\x7f]/.test(summary))))) {
      await client.query('ROLLBACK'); transactionOpen = false;
      return { error: 'INVALID_SUMMARY' };
    }
    if (issueType === 'OTHER' && summary && description.length > 1000) {
      await client.query('ROLLBACK'); transactionOpen = false;
      return { error: 'INVALID_OTHER_DESCRIPTION' };
    }

    const evidenceResult = await client.query(
      `
        SELECT evidence_id, stored_filename
        FROM dispute_evidence
        WHERE dispute_id = $1
        ORDER BY uploaded_at ASC, evidence_id ASC
        FOR UPDATE
      `,
      [disputeId]
    );
    const existingIds = new Set(evidenceResult.rows.map((item) => item.evidence_id));
    const idsToKeep = keptEvidenceIds === null ? [...existingIds] : keptEvidenceIds;

    if (idsToKeep.some((evidenceId) => !existingIds.has(evidenceId))) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "INVALID_EVIDENCE_SELECTION" };
    }
    if (idsToKeep.length + files.length > 3) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "EVIDENCE_LIMIT" };
    }

    const removedEvidence = evidenceResult.rows.filter(
      (item) => !idsToKeep.includes(item.evidence_id)
    );
    const fields = ['reported_tracking_number', 'reported_courier_name', 'reported_delivery_date'];
    const [trackingNumber, courier, deliveryDate] = fields.map(field =>
      Object.hasOwn(input, field) ? reported.value[field] : current[field]);
    if (issueType === 'PARCEL_NOT_IN_SYSTEM' && !current.parcel_id && !(trackingNumber && courier && deliveryDate)) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return { error: 'ISSUE_DELIVERY_DETAILS_REQUIRED' };
    }
    const nextSummary = issueType === 'OTHER' ? summary : null;
    const changes = {};
    for (const [field, before, after] of [
      ['issue_type', current.issue_type, issueType],
      ['tracking_number', current.reported_tracking_number, trackingNumber],
      ['courier', current.reported_courier_name, courier],
      ['reported_delivery_date', current.reported_delivery_date, deliveryDate]
    ]) {
      if ((before ?? null) !== (after ?? null)) changes[field] = { before: before ?? null, after: after ?? null };
    }
    if (current.description !== description) changes.description_updated = true;
    if ((current.summary ?? null) !== (nextSummary ?? null)) changes.summary_updated = true;
    if (files.length || removedEvidence.length) {
      changes.attachment_change = files.length && removedEvidence.length ? 'Replaced' : files.length ? 'Added' : 'Removed';
    }
    if (!Object.keys(changes).length) {
      await client.query('COMMIT'); transactionOpen = false;
      const unchanged = await getDispute({ requester, disputeId });
      return { message: 'Issue updated successfully.', dispute: unchanged.dispute, removed_evidence_filenames: [] };
    }

    if (removedEvidence.length > 0) {
      await client.query(
        `DELETE FROM dispute_evidence WHERE dispute_id = $1 AND evidence_id = ANY($2::uuid[])`,
        [disputeId, removedEvidence.map((item) => item.evidence_id)]
      );
    }

    for (const file of files) {
      await client.query(
        `
          INSERT INTO dispute_evidence (
            dispute_id,
            stored_filename,
            original_filename,
            mime_type,
            file_size
          )
          VALUES ($1, $2, $3, $4, $5)
        `,
        [disputeId, file.filename, file.originalname, file.mimetype, file.size]
      );
    }

    await client.query(
      `UPDATE disputes SET issue_type = $1, description = $2,
        reported_tracking_number = $4, reported_courier_name = $5, reported_delivery_date = $6, summary = $7 WHERE dispute_id = $3`,
      [issueType, description, disputeId, trackingNumber, courier, deliveryDate, nextSummary]
    );
    await client.query(
      `
        INSERT INTO dispute_status_history (
          dispute_id,
          previous_status,
          new_status,
          actor_user_id,
          note
        )
        VALUES ($1, 'OPEN', 'OPEN', $2, 'Resident updated issue details.')
      `,
      [disputeId, requester.user_id]
    );

    await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.DISPUTE_EDITED,
      entityType: "DISPUTE",
      entityId: disputeId,
      entityReference: current.dispute_reference,
      description: `Issue ${current.dispute_reference} details were edited by the Resident.`,
      metadata: {
        dispute_reference: current.dispute_reference,
        tracking_number: current.tracking_number,
        unit: current.full_unit_code,
        changes
      }
    });

    await client.query("COMMIT");
    transactionOpen = false;
    const updated = await getDispute({ requester, disputeId });

    return {
      message: "Issue updated successfully.",
      dispute: updated.dispute,
      removed_evidence_filenames: removedEvidence.map((item) => item.stored_filename)
    };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteResidentDispute({ requester, disputeId }) {
  if (requester?.role !== "RESIDENT") return { error: "FORBIDDEN" };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await getDisputeRow(disputeId, client, { lock: true });
    if (!current || current.resident_user_id !== requester.user_id || current.status !== 'OPEN') {
      await client.query('ROLLBACK');
      return { error: !current || current.resident_user_id !== requester.user_id ? 'DISPUTE_NOT_FOUND' : 'DISPUTE_NOT_OPEN' };
    }
    await client.query('UPDATE disputes SET deleted_at=NOW() WHERE dispute_id=$1', [disputeId]);
    await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.DISPUTE_DELETED,
      entityType: "DISPUTE",
      entityId: disputeId,
      entityReference: current.dispute_reference,
      description: `Issue ${current.dispute_reference} was withdrawn by the Resident.`,
      metadata: {
        dispute_reference: current.dispute_reference,
        tracking_number: current.tracking_number,
        unit: current.full_unit_code,
        issue_type: current.issue_type,
        previous_status: current.status
      }
    });
    await client.query('COMMIT');
    return { message: "Issue deleted successfully." };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

function toSafeDisputeMessage(row, { hideStaffIdentity = false, residentUnit } = {}) {
  return {
    message_id: row.message_id,
    message: row.message,
    created_at: row.created_at,
    ...(row.photo_filename && { has_photo: true, photo_count: 1 + Number(row.extra_photo_count || 0) }),
    ...(row.is_resolution ? { message_type: 'RESOLUTION' } : {}),
    ...(row.is_internal ? { is_internal: true, mentions: row.mentions || [] } : {}),
    ...(row.unread_mention === true && { unread_mention: true }),
    sender: hideStaffIdentity && STAFF_ROLES.has(row.sender_role) ? { name: 'Staff', role: 'STAFF', user_id: null } : {
      user_id: row.sender_user_id,
      name: row.sender_role === 'RESIDENT' ? residentUnit || 'Resident' : displayName(row.first_name, row.last_name),
      role: row.sender_role,
      ...(!hideStaffIdentity && row.sender_role === 'RESIDENT' && { avatar_initial: residentAvatarInitial(row.sender_email) }),
      ...(!hideStaffIdentity && row.profile_photo_updated_at && { profile_photo_updated_at: row.profile_photo_updated_at })
    }
  };
}

export async function markDisputeMessagesRead({ requester, disputeId, messageIds, scope }) {
  const resident = requester?.role === 'RESIDENT';
  if ((!resident && !STAFF_ROLES.has(requester?.role)) || !isUuid(requester.user_id)) return { error: 'FORBIDDEN' };
  const staffMentions = scope === 'staff';
  if (staffMentions && resident) return { error: 'FORBIDDEN' };
  if (scope !== undefined && !staffMentions) return { error: 'INVALID_MESSAGE_SELECTION' };
  if (!isUuid(disputeId)) return { error: 'INVALID_DISPUTE_ID' };
  if (!Array.isArray(messageIds) || !messageIds.length || messageIds.length > 100 || messageIds.some(id => typeof id !== 'string' || !isUuid(id))) return { error: 'INVALID_MESSAGE_SELECTION' };
  const ids = [...new Set(messageIds.map(id => id.toLowerCase()))];
  const client = await pool.connect();
  let open = false;
  try {
    await client.query('BEGIN'); open = true;
    const dispute = await getDisputeRow(disputeId, client, { lock: true });
    if (!dispute || !canAccessDispute(requester, dispute)) { await client.query('ROLLBACK'); open = false; return { error: 'DISPUTE_NOT_FOUND' }; }
    const selected = staffMentions
      ? await client.query(`SELECT mm.message_id FROM dispute_message_mentions mm
        JOIN dispute_messages dm ON dm.message_id = mm.message_id
        WHERE dm.dispute_id = $1 AND dm.is_internal AND mm.user_id = $2 AND mm.message_id = ANY($3::uuid[])`, [disputeId, requester.user_id, ids])
      : await client.query(`SELECT dm.message_id FROM dispute_messages dm
      JOIN users sender ON sender.user_id = dm.sender_user_id
      WHERE dm.dispute_id = $1 AND NOT dm.is_internal AND dm.message_id = ANY($3::uuid[])
        AND CASE WHEN $4::boolean THEN sender.role IN ('ADMIN', 'GUARD') AND NOT dm.is_resolution
          ELSE dm.sender_user_id = $2 END`, [disputeId, dispute.resident_user_id, ids, resident]);
    if (selected.rows.length !== ids.length) { await client.query('ROLLBACK'); open = false; return { error: 'INVALID_MESSAGE_SELECTION' }; }
    const result = staffMentions
      ? await client.query(`UPDATE dispute_message_mentions SET read_at = NOW()
        WHERE message_id = ANY($1::uuid[]) AND user_id = $2 AND read_at IS NULL RETURNING message_id`, [ids, requester.user_id])
      : await client.query(`INSERT INTO dispute_message_reads(message_id, user_id)
        SELECT unnest($1::uuid[]), $2::uuid ON CONFLICT DO NOTHING RETURNING message_id`, [ids, requester.user_id]);
    await client.query('COMMIT'); open = false;
    if (result.rowCount) emitToUser(requester.user_id, 'dispute:changed', { dispute_id: disputeId, action: staffMentions ? 'MENTIONS_READ' : 'MESSAGES_READ' });
    return { read_count: result.rowCount };
  } catch (error) { if (open) await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function listDisputeMessages({ requester, disputeId, filters = {} }) {
  const internal = filters.scope === 'staff';
  if (internal && !STAFF_ROLES.has(requester?.role)) return { error: 'FORBIDDEN' };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const dispute = await getDisputeRow(disputeId);
  if (!dispute || !canAccessDispute(requester, dispute)) return { error: "DISPUTE_NOT_FOUND" };

  const page = toPositiveInteger(filters.page, 1, 100000);
  const limit = toPositiveInteger(filters.limit, 50, 100);
  const offset = (page - 1) * limit;
  const result = await pool.query(
    `
      SELECT
        dm.message_id,
        dm.message,
        dm.photo_filename,
        (SELECT count(*) FROM dispute_message_photos p WHERE p.message_id = dm.message_id) AS extra_photo_count,
        dm.is_internal,
        dm.is_resolution,
        ${internal ? `EXISTS (SELECT 1 FROM dispute_message_mentions mm
          WHERE mm.message_id = dm.message_id AND mm.user_id = $5 AND mm.read_at IS NULL) AS unread_mention,` : ''}
        (SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', mu.user_id,
          'name', concat_ws(' ', mu.first_name, mu.last_name), 'role', mu.role)), '[]'::jsonb)
          FROM dispute_message_mentions mm JOIN users mu ON mu.user_id = mm.user_id WHERE mm.message_id = dm.message_id) AS mentions,
        dm.created_at,
        sender.user_id AS sender_user_id,
        sender.first_name,
        sender.last_name,
        sender.email AS sender_email,
        sender.role AS sender_role,
        sender.profile_photo_updated_at,
        COUNT(*) OVER() AS total_count
      FROM dispute_messages dm
      INNER JOIN users sender ON sender.user_id = dm.sender_user_id
      WHERE dm.dispute_id = $1
        AND dm.is_internal = $4
      ORDER BY dm.created_at ASC, dm.message_id ASC
      LIMIT $2 OFFSET $3
    `,
    [disputeId, limit, offset, internal, ...(internal ? [requester.user_id] : [])]
  );
  const total = Number(result.rows[0]?.total_count || 0);

  return {
    messages: result.rows.map(row => toSafeDisputeMessage(row, {
      hideStaffIdentity: requester.role === 'RESIDENT', residentUnit: dispute.full_unit_code
    })),
    conversation: { read_only: dispute.status === "RESOLVED" },
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit)
    }
  };
}

export async function listIssueCollaborationStaff({ requester, filters = {} }) {
  if (!STAFF_ROLES.has(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  const page = toPositiveInteger(filters.page, 1, 100000), limit = toPositiveInteger(filters.limit, 100, 100);
  const result = await pool.query(`SELECT user_id, first_name, last_name, role, profile_photo_updated_at, COUNT(*) OVER() AS total_count
    FROM users WHERE role IN ('ADMIN', 'GUARD') AND status = 'ACTIVE' AND user_id <> $1
    ORDER BY first_name, last_name, user_id LIMIT $2 OFFSET $3`, [requester.user_id, limit, (page - 1) * limit]);
  const total = Number(result.rows[0]?.total_count || 0);
  return { staff: result.rows.map(person => ({ user_id: person.user_id, name: displayName(person.first_name, person.last_name) || person.role, role: person.role, profile_photo_updated_at: person.profile_photo_updated_at })),
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) } };
}

async function changeIssueTeam({ requester, disputeId, action, userId, reason, successorId }) {
  if (!STAFF_ROLES.has(requester?.role) || !requester.user_id) return { error: 'FORBIDDEN' };
  if (!isUuid(disputeId)) return { error: 'INVALID_DISPUTE_ID' };
  if (['ACCEPT', 'DECLINE', 'CANCEL'].includes(action)) return { error: 'INVITATIONS_REMOVED' };
  const selfAction = ['ASSIGN', 'LEAVE'].includes(action);
  const targetId = selfAction ? requester.user_id : userId;
  if (typeof targetId !== 'string' || !isUuid(targetId)) return { error: 'INVALID_COLLABORATOR' };
  if (action === 'INVITE' && targetId.toLowerCase() === requester.user_id.toLowerCase()) return { error: 'INVALID_COLLABORATOR' };
  if (action === 'REMOVE') return { error: 'FORBIDDEN' };
  if (reason !== undefined && (typeof reason !== 'string' || reason.trim().length > 1000 || reason.includes('\0'))) return { error: 'INVALID_HANDLER_REASON' };
  if (successorId !== undefined && (action !== 'LEAVE' || typeof successorId !== 'string' || !isUuid(successorId))) return { error: 'INVALID_HANDOVER_SUCCESSOR' };
  const noteReason = reason?.trim() || null;
  const client = await pool.connect();
  let open = false;
  try {
    await client.query('BEGIN'); open = true;
    const people = (await client.query(`SELECT user_id, first_name, last_name, role, status FROM users
      WHERE user_id = ANY($1::uuid[]) ORDER BY user_id FOR SHARE`, [[requester.user_id, targetId, ...(successorId ? [successorId] : [])]])).rows;
    const actor = people.find(person => person.user_id === requester.user_id);
    const person = people.find(person => person.user_id === targetId.toLowerCase());
    const dispute = await getDisputeRow(disputeId, client, { lock: true });
    let error = !actor || actor.status !== 'ACTIVE' || !STAFF_ROLES.has(actor.role) ? 'FORBIDDEN'
      : !dispute ? 'DISPUTE_NOT_FOUND' : null;
    const members = !error ? (await client.query(`SELECT dc.*, u.first_name, u.last_name, u.role FROM dispute_collaborators dc
      JOIN users u ON u.user_id = dc.user_id WHERE dc.dispute_id = $1 AND dc.ended_at IS NULL
        AND u.status = 'ACTIVE' AND u.role IN ('ADMIN', 'GUARD')
      ORDER BY dc.joined_at NULLS LAST, dc.invited_at, dc.user_id`, [disputeId])).rows : [];
    const member = members.find(item => item.user_id === targetId.toLowerCase());
    const actorHandling = members.some(item => item.user_id === requester.user_id && item.joined_at);
    if (!error && dispute.status === 'RESOLVED') error = 'CONVERSATION_READ_ONLY';
    if (!error && ['INVITE', 'ASSIGN'].includes(action) && dispute.status === 'OPEN') error = 'ISSUE_NOT_UNDER_REVIEW';
    const adminAddingHandler = action === 'INVITE' && actor?.role === 'ADMIN';
    if (!error && action === 'INVITE' && !actorHandling && !adminAddingHandler) error = 'NOT_ASSIGNED_HANDLER';
    if (!error && action === 'ASSIGN' && !actorHandling && dispute.status !== 'IN_REVIEW_GUARD'
      && !(dispute.status === 'IN_REVIEW_ADMIN' && actor.role === 'ADMIN')) error = 'ISSUE_SELF_ASSIGN_REVIEW_ONLY';
    if (!error && action === 'ASSIGN' && !actorHandling && actor.role === 'GUARD'
      && members.some(item => item.joined_at)) error = 'ISSUE_ALREADY_HAS_HANDLER';
    if (!error && ['INVITE', 'ASSIGN'].includes(action) && (!person || person.status !== 'ACTIVE' || !STAFF_ROLES.has(person.role))) error = 'INVALID_COLLABORATOR';
    if (!error && action === 'INVITE' && actor.role === 'GUARD' && person.role !== 'GUARD') error = 'INVITE_ROLE_FORBIDDEN';
    if (!error && action === 'INVITE' && targetId.toLowerCase() === requester.user_id) error = 'INVALID_COLLABORATOR';
    if (!error && action === 'INVITE' && member) error = 'COLLABORATION_ALREADY_INVITED';
    if (!error && ['INVITE', 'ASSIGN'].includes(action) && !member && members.length >= 5) error = 'ISSUE_HANDLER_LIMIT';
    if (!error && action === 'LEAVE' && !member?.joined_at) error = 'HANDLER_NOT_FOUND';
    const remaining = members.filter(item => item.joined_at && item.user_id !== requester.user_id);
    const investigationHandover = action === 'LEAVE' && dispute?.status === 'IN_REVIEW_ADMIN' && actor?.role === 'ADMIN'
      && (dispute.investigation_admin_user_id === requester.user_id || !remaining.some(item => item.role === 'ADMIN'));
    const teamHandover = action === 'LEAVE' && ['IN_REVIEW_GUARD', 'ESCALATED'].includes(dispute?.status) && !remaining.length;
    const handingOver = investigationHandover || teamHandover;
    const successor = handingOver && people.find(item => item.user_id === successorId?.toLowerCase()
      && item.user_id !== requester.user_id && item.status === 'ACTIVE' && STAFF_ROLES.has(item.role)
      && (!investigationHandover || item.role === 'ADMIN'));
    if (!error && handingOver && !successor) error = investigationHandover ? 'INVALID_INVESTIGATION_SUCCESSOR' : 'INVALID_HANDOVER_SUCCESSOR';
    if (!error && !handingOver && successorId) error = 'HANDOVER_NOT_REQUIRED';
    if (error) { await client.query('ROLLBACK'); open = false; return { error }; }
    if (action === 'ASSIGN' && member?.joined_at) {
      await client.query('COMMIT'); open = false;
      return { message: 'You are already handling this issue.', dispute: toSafeDispute(await getDisputeRow(disputeId, pool, { viewerId: requester.user_id }), { includePrivateStaffFields: true }) };
    }
    const name = displayName(person?.first_name || member?.first_name, person?.last_name || member?.last_name) || 'Staff member';
    const successorName = successor && displayName(successor.first_name, successor.last_name);
    if (action === 'LEAVE') {
      await client.query('UPDATE dispute_collaborators SET ended_at = clock_timestamp(), ended_action = $3 WHERE dispute_id = $1 AND user_id = $2 AND ended_at IS NULL', [disputeId, targetId, action]);
    }
    const newHandlerId = action === 'LEAVE' ? successor && !remaining.some(item => item.user_id === successor.user_id) && successor.user_id : targetId;
    if (newHandlerId) {
      await client.query(`INSERT INTO dispute_collaborators(dispute_id, user_id, invited_by_user_id, invited_at, joined_at)
        VALUES($1, $2, $3, clock_timestamp(), clock_timestamp())
        ON CONFLICT(dispute_id, user_id) DO UPDATE SET invited_by_user_id = EXCLUDED.invited_by_user_id,
          invited_at = EXCLUDED.invited_at, joined_at = EXCLUDED.joined_at, ended_at = NULL, ended_action = NULL
        RETURNING invited_at`, [disputeId, newHandlerId, requester.user_id]);
    }
    const notes = {
      ASSIGN: `${name} assigned themselves to this issue.`, INVITE: `Added ${name} as a handler.`,
      LEAVE: successor ? `Handed over ${investigationHandover ? 'the investigation' : 'the issue'} to ${successorName || 'another staff member'} and stepped down as a handler.` : `${name} left this issue.`
    };
    await client.query(`UPDATE disputes SET updated_at = clock_timestamp(), assigned_staff_user_id =
      (SELECT dc.user_id FROM dispute_collaborators dc JOIN users u ON u.user_id = dc.user_id
        WHERE dc.dispute_id = $1 AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL
          AND u.status = 'ACTIVE' AND u.role IN ('ADMIN', 'GUARD') ORDER BY dc.joined_at, dc.invited_at, dc.user_id LIMIT 1),
      investigation_admin_user_id = COALESCE($2::uuid, investigation_admin_user_id),
      primary_handler_user_id = COALESCE($3::uuid, primary_handler_user_id)
      WHERE dispute_id = $1`, [disputeId, investigationHandover ? successor.user_id : null, teamHandover ? successor.user_id : null]);
    const teamEvent = await client.query(`INSERT INTO dispute_status_history(dispute_id, previous_status, new_status, actor_user_id, subject_user_id, related_user_id, action, reason, note, created_at)
      VALUES($1, $2, $2, $3, $4, $8, $5, $6, $7, clock_timestamp()) RETURNING history_id`,
      [disputeId, dispute.status, requester.user_id, targetId, action === 'INVITE' ? 'HANDLER_ADDED' : action, noteReason, notes[action], successor?.user_id || null]);
    await recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.ISSUE_HANDLERS_CHANGED, entityType: 'DISPUTE',
      entityId: disputeId, entityReference: dispute.dispute_reference, description: notes[action],
      metadata: { dispute_reference: dispute.dispute_reference, unit: dispute.full_unit_code,
        collaboration_event: action, subject_user_id: targetId, reason: noteReason,
        ...(action === 'LEAVE' ? { handler_removed: name } : { handler_added: name }),
        ...(investigationHandover ? { responsible_admin: successorName, responsible_admin_user_id: successor.user_id }
          : teamHandover ? { handler_added: successorName, handover_to_user_id: successor.user_id } : {}) } });
    const recipientIds = successor ? [successor.user_id] : action === 'INVITE' ? [targetId] : [];
    const handoverTitle = `${investigationHandover ? 'Investigation' : 'Issue'} handed over to you: ${dispute.dispute_reference}`;
    const handoverMessage = `You are now ${investigationHandover ? 'the responsible admin' : 'the handler'} for issue ${dispute.dispute_reference}. Open the issue to view the details.`;
    const envelopes = await persistRecipientNotifications({ client, recipientIds: recipientIds.filter(id => id !== requester.user_id), dispute, staffOnly: true,
      title: successor ? handoverTitle : 'Added to an issue',
      message: successor ? handoverMessage : `You are now a handler for issue ${dispute.dispute_reference}. Open the issue to view the details.`,
      copy: successor ? { title: handoverTitle, message: handoverMessage }
        : { title: `Added to issue ${dispute.dispute_reference}`, message: `You've been added as a handler for issue ${dispute.dispute_reference}.` },
      pushVariant: investigationHandover ? 'ISSUE_HANDOVER' : teamHandover ? 'ISSUE_TEAM_HANDOVER' : 'ISSUE_HANDLER',
      eventKey: `team-${teamEvent.rows[0].history_id}` });
    await client.query('COMMIT'); open = false;
    deliverNotificationsInBackground(envelopes, 'issue team'); await emitDisputeChanged(disputeId, 'TEAM_CHANGED');
    const messages = { ASSIGN: 'You are now handling this issue.', INVITE: `${name} is now handling this issue.`, LEAVE: 'You have left this issue.' };
    return { message: messages[action], dispute: toSafeDispute(await getDisputeRow(disputeId, pool, { viewerId: requester.user_id }), { includePrivateStaffFields: true }) };
  } catch (error) {
    if (open) await client.query('ROLLBACK');
    if (error.code === '23514' && error.message.includes('ISSUE_HANDLER_LIMIT')) return { error: 'ISSUE_HANDLER_LIMIT' };
    throw error;
  } finally { client.release(); }
}

export const inviteIssueCollaborator = input => changeIssueTeam({ ...input, action: 'INVITE' });
export const assignIssueToSelf = input => changeIssueTeam({ ...input, action: 'ASSIGN' });
export const joinIssueCollaboration = input => changeIssueTeam({ ...input, action: 'ACCEPT' });
export const declineIssueCollaboration = input => changeIssueTeam({ ...input, action: 'DECLINE' });
export const leaveIssue = input => changeIssueTeam({ ...input, action: 'LEAVE' });
export const removeIssueHandler = input => changeIssueTeam({ ...input, action: 'REMOVE' });
export const cancelIssueInvitation = input => changeIssueTeam({ ...input, action: 'CANCEL' });

export async function getDisputeParticipantPhoto({ requester, disputeId, userId }) {
  if (!STAFF_ROLES.has(requester?.role)) return { error: 'FORBIDDEN' };
  if (!isUuid(disputeId) || !isUuid(userId)) return { error: 'MESSAGE_PHOTO_NOT_FOUND' };
  const result = await pool.query(`SELECT u.profile_photo, u.profile_photo_type
    FROM users u WHERE u.user_id = $2 AND u.profile_photo IS NOT NULL
      AND EXISTS (SELECT 1 FROM disputes d WHERE d.dispute_id = $1 AND d.deleted_at IS NULL AND (
        (d.resident_user_id = u.user_id AND u.role = 'RESIDENT' AND u.status = 'ACTIVE')
        OR EXISTS (SELECT 1 FROM dispute_messages dm WHERE dm.dispute_id = d.dispute_id AND dm.sender_user_id = u.user_id)
        OR EXISTS (SELECT 1 FROM dispute_status_history h
          WHERE h.dispute_id = d.dispute_id AND h.actor_user_id = u.user_id AND u.role = 'RESIDENT' AND u.status = 'ACTIVE')
      ))`, [disputeId, userId]);
  return result.rows[0] ? { photo: result.rows[0] } : { error: 'MESSAGE_PHOTO_NOT_FOUND' };
}

export async function getDisputeMessagePhotoFile({ requester, disputeId, messageId, position = 1 }) {
  if (!isUuid(disputeId) || !isUuid(messageId) || ![1, 2, 3].includes(position)) return { error: 'MESSAGE_PHOTO_NOT_FOUND' };
  const resident = requester?.role === 'RESIDENT';
  if (!resident && !STAFF_ROLES.has(requester?.role)) return { error: 'MESSAGE_PHOTO_NOT_FOUND' };
  const result = await pool.query(`
    SELECT CASE WHEN $5 = 1 THEN dm.photo_filename ELSE p.photo_filename END AS photo_filename,
           CASE WHEN $5 = 1 THEN dm.photo_mime_type ELSE p.photo_mime_type END AS photo_mime_type
    FROM dispute_messages dm JOIN disputes d ON d.dispute_id = dm.dispute_id
    LEFT JOIN dispute_message_photos p ON p.message_id = dm.message_id AND p.position = $5
    WHERE d.dispute_id = $1 AND dm.message_id = $2 AND d.deleted_at IS NULL
      AND (($5 = 1 AND dm.photo_filename IS NOT NULL) OR p.photo_filename IS NOT NULL)
      AND ($3::boolean OR (d.resident_user_id = $4::uuid AND NOT dm.is_internal))`,
  [disputeId, messageId, !resident, requester.user_id, position]);
  return result.rows[0] ? { photo: result.rows[0] } : { error: 'MESSAGE_PHOTO_NOT_FOUND' };
}

export async function createDisputeMessage({ requester, disputeId, message = '', photos = [], internal = false, mentionUserIds = [] }) {
  if (typeof internal !== 'boolean' || !Array.isArray(mentionUserIds) || mentionUserIds.length > 10
    || mentionUserIds.some(id => typeof id !== 'string' || !isUuid(id))) return { error: 'INVALID_MENTIONS' };
  const mentions = [...new Set(mentionUserIds.map(id => id.toLowerCase()))];
  if ((internal || mentions.length) && !STAFF_ROLES.has(requester?.role)) return { error: 'FORBIDDEN' };
  if (mentions.length && (!internal || mentions.includes(requester.user_id))) return { error: 'INVALID_MENTIONS' };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const normalizedMessage = normalizeText(message, MAX_DISPUTE_MESSAGE_LENGTH + 1);
  if (!Array.isArray(photos) || photos.length > 3 || typeof message !== 'string'
    || (!normalizedMessage && !photos.length) || normalizedMessage.length > MAX_DISPUTE_MESSAGE_LENGTH) {
    return { error: "INVALID_MESSAGE" };
  }

  const client = await pool.connect();
  let transactionOpen = false;
  let envelopes = [];

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const dispute = await getDisputeRow(disputeId, client, { lock: true });

    if (!dispute || !canAccessDispute(requester, dispute)) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "DISPUTE_NOT_FOUND" };
    }
    if (dispute.status === "RESOLVED") {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "CONVERSATION_READ_ONLY" };
    }

    if (!internal && requester.role === 'GUARD') {
      let replyError;
      if (dispute.status === 'OPEN') replyError = 'ISSUE_REVIEW_REQUIRED_TO_REPLY';
      else {
        const { rowCount } = await client.query(`SELECT 1 FROM dispute_collaborators dc JOIN users u ON u.user_id = dc.user_id
          WHERE dc.dispute_id = $1 AND dc.user_id = $2 AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL
            AND u.role = 'GUARD' AND u.status = 'ACTIVE'`, [disputeId, requester.user_id]);
        if (!rowCount) replyError = 'ISSUE_HANDLER_REQUIRED_TO_REPLY';
      }
      if (replyError) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return { error: replyError };
      }
    }

    const mentioned = mentions.length ? (await client.query(`SELECT user_id, first_name, last_name, role FROM users
      WHERE user_id = ANY($1::uuid[]) AND role IN ('ADMIN', 'GUARD') AND status = 'ACTIVE'
      ORDER BY user_id FOR SHARE`, [mentions])).rows : [];
    if (mentioned.length !== mentions.length) {
      await client.query('ROLLBACK'); transactionOpen = false; return { error: 'INVALID_MENTIONS' };
    }

    const insertResult = await client.query(
      `
        INSERT INTO dispute_messages (dispute_id, sender_user_id, message, is_internal, photo_filename, photo_mime_type)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING message_id, message, created_at, sender_user_id, is_internal, photo_filename
      `,
      [disputeId, requester.user_id, normalizedMessage, internal, photos[0]?.filename ?? null, photos[0]?.mimetype ?? null]
    );
    const inserted = insertResult.rows[0];
    for (const [index, photo] of photos.slice(1).entries()) {
      await client.query(`INSERT INTO dispute_message_photos (message_id, position, photo_filename, photo_mime_type)
        VALUES ($1, $2, $3, $4)`, [inserted.message_id, index + 2, photo.filename, photo.mimetype]);
    }
    const senderResult = await client.query(
      `SELECT first_name, last_name, role, email AS sender_email, profile_photo_updated_at FROM users WHERE user_id = $1`,
      [requester.user_id]
    );
    for (const person of mentioned) {
      await client.query('INSERT INTO dispute_message_mentions(message_id, user_id) VALUES($1, $2)', [inserted.message_id, person.user_id]);
    }
    const recipientIds = requester.role === 'RESIDENT'
      ? (dispute.collaborators || []).filter(person => person.joined_at).map(person => person.user_id)
      : [dispute.resident_user_id];
    const sender = senderResult.rows[0];
    const senderName = displayName(sender?.first_name, sender?.last_name) || (requester.role === 'ADMIN' ? 'An Admin' : 'A Guard');

    if (recipientIds.length && !internal) {
      envelopes = await persistRecipientNotifications({
        client,
        recipientIds,
        dispute,
        title: "New issue message",
        message: `A new message was posted in issue ${dispute.dispute_reference}.`,
        copy: requester.role === 'RESIDENT'
          ? { title: `New resident reply on ${dispute.dispute_reference}`, message: `The resident replied to issue ${dispute.dispute_reference}.` }
          : { title: `New reply on ${dispute.dispute_reference}`, message: residentIssueReplyMessage(dispute.dispute_reference) },
        pushVariant: requester.role === 'RESIDENT' ? 'ISSUE_RESIDENT_REPLY' : 'ISSUE_STAFF_REPLY',
        eventKey: `message-${inserted.message_id}`,
        // Replies on one issue share a single unread notification per person.
        threadKey: `issue-replies:${dispute.dispute_id}`,
        threadCopy: count => requester.role === 'RESIDENT'
          ? { title: `${count} new resident replies on ${dispute.dispute_reference}`,
            message: `The resident sent ${count} new replies on issue ${dispute.dispute_reference}.` }
          : { title: `${count} new replies on ${dispute.dispute_reference}`,
            message: `The management team sent ${count} new replies on your issue ${dispute.dispute_reference}.` }
      });
    }
    if (internal) {
      envelopes = await persistRecipientNotifications({
        client, recipientIds: mentions, dispute,
        title: 'You were mentioned in an issue',
        message: `You were mentioned in an internal note on issue ${dispute.dispute_reference}. Open the issue to respond. This does not assign you as a handler.`,
        copy: { title: `You were mentioned on ${dispute.dispute_reference}`,
          message: `${senderName} mentioned you in an internal note on issue ${dispute.dispute_reference}.` },
        pushVariant: 'ISSUE_MENTION',
        eventKey: `message-${inserted.message_id}`, staffOnly: true,
        threadKey: `issue-mentions:${dispute.dispute_id}`,
        threadCopy: count => ({ title: `Mentioned ${count} times on ${dispute.dispute_reference}`,
          message: `You were mentioned ${count} times in internal notes on issue ${dispute.dispute_reference}.` })
      });
    }

    await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.DISPUTE_MESSAGE_SENT,
      entityType: "DISPUTE",
      entityId: disputeId,
      entityReference: dispute.dispute_reference,
      description: `A ${requester.role.toLowerCase()} message was sent in issue ${dispute.dispute_reference}.`,
      metadata: {
        dispute_reference: dispute.dispute_reference,
        tracking_number: dispute.tracking_number,
        unit: dispute.full_unit_code,
        sender_role: requester.role,
        is_internal: internal,
        mentioned_user_ids: mentions
      }
    });

    await client.query("COMMIT");
    transactionOpen = false;
    deliverNotificationsInBackground(envelopes, 'issue message');
    await emitDisputeChanged(disputeId, "MESSAGE_CREATED", !internal && requester.role !== 'RESIDENT' ? dispute.resident_user_id : null);

    return {
      message: "Message sent successfully.",
      dispute_message: toSafeDisputeMessage({
        ...inserted,
        extra_photo_count: Math.max(0, photos.length - 1),
        ...senderResult.rows[0],
        mentions: mentioned.map(person => ({ user_id: person.user_id, name: displayName(person.first_name, person.last_name), role: person.role })),
        sender_role: senderResult.rows[0]?.role
      }, { hideStaffIdentity: requester.role === 'RESIDENT', residentUnit: dispute.full_unit_code })
    };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function isDisputeTransitionAllowed(role, currentStatus, targetStatus) {
  return canTransitionIssue(role, currentStatus, targetStatus);
}

function historyNote(targetStatus, delegatedReviewer) {
  const notes = {
    IN_REVIEW_GUARD: delegatedReviewer ? `Started the review and assigned ${delegatedReviewer}.` : 'Started the review.',
    ESCALATED: 'Issue escalated for admin intervention.',
    IN_REVIEW_ADMIN: 'Started the admin investigation.',
    RESOLVED: "Issue closed."
  };
  return notes[targetStatus];
}

export async function transitionDispute({ requester, disputeId, input }) {
  if (!STAFF_ROLES.has(requester?.role)) return { error: "FORBIDDEN" };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const targetStatus = normalizeEnum(input?.status);
  if (!STATUS_SET.has(targetStatus)) return { error: "INVALID_STATUS" };
  const resolution = targetStatus === 'RESOLVED' ? validateResolutionResponse(input?.resolution_response) : null;
  const rawOutcome = input?.closure_outcome;
  const closureOutcome = typeof rawOutcome === 'string' ? rawOutcome.trim() : '';
  if (resolution && rawOutcome !== undefined && (!closureOutcome || closureOutcome.length > 200)) return { error: 'INVALID_CLOSURE_OUTCOME' };

  const guardResponse = Object.hasOwn(input || {}, "guard_response")
    ? normalizeText(input.guard_response, 4000)
    : null;
  const adminNotes = Object.hasOwn(input || {}, "admin_resolution_notes")
    ? normalizeText(input.admin_resolution_notes, 4000)
    : null;
  if (requester.role === "GUARD" && adminNotes !== null) return { error: "ADMIN_NOTES_FORBIDDEN" };
  if (requester.role === "ADMIN" && guardResponse !== null) return { error: "GUARD_RESPONSE_FORBIDDEN" };

  const client = await pool.connect();
  let transactionOpen = false;
  let envelopes = [];

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    const actor = (await client.query('SELECT role, status FROM users WHERE user_id = $1 FOR SHARE', [requester.user_id])).rows[0];
    if (!actor || actor.status !== 'ACTIVE' || actor.role !== requester.role || !STAFF_ROLES.has(actor.role)) {
      await client.query('ROLLBACK'); transactionOpen = false; return { error: 'FORBIDDEN' };
    }
    const current = await getDisputeRow(disputeId, client, { lock: true });
    if (!current) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "DISPUTE_NOT_FOUND" };
    }
    if (!isDisputeTransitionAllowed(requester.role, current.status, targetStatus)) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "INVALID_TRANSITION" };
    }
    const accepted = (await client.query(`SELECT 1 FROM dispute_collaborators dc JOIN users u ON u.user_id = dc.user_id
      WHERE dc.dispute_id = $1 AND dc.user_id = $2 AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL
        AND u.status = 'ACTIVE' AND u.role IN ('ADMIN', 'GUARD')`, [disputeId, requester.user_id])).rowCount > 0;
    if (current.status !== 'OPEN' && requester.role !== 'ADMIN' && !accepted) {
      await client.query("ROLLBACK");
      transactionOpen = false;
      return { error: "NOT_ASSIGNED_HANDLER" };
    }

    if (resolution?.error) {
      await client.query('ROLLBACK'); transactionOpen = false; return resolution;
    }
    let assignedStaffUserId = current.assigned_staff_user_id;
    let assignedHandlerName;
    if (current.status === 'OPEN' || targetStatus === 'IN_REVIEW_ADMIN') {
      const selectedId = current.status === 'OPEN' ? input?.handler_user_id || requester.user_id : requester.user_id;
      if (!isUuid(selectedId) || (requester.role === 'GUARD' && selectedId !== requester.user_id)
        || (current.status !== 'OPEN' && input?.handler_user_id && input.handler_user_id !== requester.user_id)) {
        await client.query('ROLLBACK'); transactionOpen = false; return { error: 'INVALID_REVIEW_HANDLER' };
      }
      const selected = (await client.query(`SELECT user_id, role, status, first_name, last_name FROM users WHERE user_id = $1 FOR SHARE`, [selectedId])).rows[0];
      if (!selected || selected.status !== 'ACTIVE' || !STAFF_ROLES.has(selected.role)
        || (current.status === 'OPEN' && selectedId !== requester.user_id && selected.role !== 'GUARD')) {
        await client.query('ROLLBACK'); transactionOpen = false; return { error: 'INVALID_REVIEW_HANDLER' };
      }
      const existing = current.collaborators?.find(person => person.user_id === selectedId);
      if (!existing && (current.collaborators?.length || 0) >= 5) {
        await client.query('ROLLBACK'); transactionOpen = false; return { error: 'ISSUE_HANDLER_LIMIT' };
      }
      await client.query(`INSERT INTO dispute_collaborators(dispute_id, user_id, invited_by_user_id, joined_at)
        VALUES($1, $2, $3, clock_timestamp()) ON CONFLICT(dispute_id, user_id) DO UPDATE
        SET joined_at = COALESCE(CASE WHEN dispute_collaborators.ended_at IS NULL THEN dispute_collaborators.joined_at END, EXCLUDED.joined_at),
          ended_at = NULL, ended_action = NULL`, [disputeId, selectedId, requester.user_id]);
      await client.query(`UPDATE disputes SET primary_handler_user_id = CASE WHEN status = 'OPEN' THEN $2::uuid ELSE primary_handler_user_id END,
        investigation_admin_user_id = CASE WHEN $3 THEN $2::uuid ELSE investigation_admin_user_id END WHERE dispute_id = $1`,
      [disputeId, selectedId, targetStatus === 'IN_REVIEW_ADMIN']);
      assignedStaffUserId = selectedId;
      assignedHandlerName = displayName(selected.first_name, selected.last_name) || selected.role;
      if (selectedId !== requester.user_id) {
        envelopes.push(...await persistRecipientNotifications({ client, recipientIds: [selectedId], dispute: current, staffOnly: true,
          title: 'Assigned to review an issue', message: `You are responsible for reviewing issue ${current.dispute_reference}.`,
          copy: { title: 'Issue assigned to you',
            message: `You've been assigned to review ${current.dispute_reference} (${disputeIssueLabel(current.issue_type)}, unit ${current.full_unit_code}).` },
          pushVariant: 'ISSUE_ASSIGNED',
          eventKey: `review-assigned-${selectedId}` }));
      }
    }
    await client.query("SELECT set_config('app.issue_actor', $1, TRUE)", [requester.user_id]);
    const isResolved = targetStatus === "RESOLVED";
    await client.query(
      `
        UPDATE disputes
        SET
          status = $1,
          assigned_staff_user_id = $2,
          guard_response = CASE
            WHEN $3::text IS NULL THEN guard_response
            ELSE NULLIF($3, '')
          END,
          admin_resolution_notes = CASE
            WHEN $4::text IS NULL THEN admin_resolution_notes
            ELSE NULLIF($4, '')
          END,
          resolved_at = CASE WHEN $5 THEN NOW() ELSE NULL END,
          resolved_by_user_id = CASE WHEN $5 THEN $6::uuid ELSE NULL::uuid END
        WHERE dispute_id = $7
      `,
      [
        targetStatus,
        assignedStaffUserId,
        guardResponse,
        adminNotes,
        isResolved,
        requester.user_id,
        disputeId
      ]
    );
    const transitionEvent = await client.query(
      `
        INSERT INTO dispute_status_history (
          dispute_id,
          previous_status,
          new_status,
          actor_user_id,
          note,
          action,
          related_user_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING history_id, created_at
      `,
      [disputeId, current.status, targetStatus, requester.user_id,
        isResolved ? `Issue closed.\n${resolution.value}` : historyNote(targetStatus, assignedStaffUserId !== requester.user_id ? assignedHandlerName : undefined),
        isResolved ? 'CLOSED' : 'STATUS_CHANGED',
        targetStatus === 'IN_REVIEW_GUARD' && assignedStaffUserId && assignedStaffUserId !== requester.user_id ? assignedStaffUserId : null]
    );
    if (isResolved) {
      await client.query(`INSERT INTO dispute_messages (dispute_id, sender_user_id, message, is_internal, is_resolution, resolution_cycle)
        SELECT $1, $2, $3, FALSE, TRUE, COALESCE(MAX(resolution_cycle), -1) + 1 FROM dispute_messages WHERE dispute_id = $1 AND is_resolution`, [disputeId, requester.user_id, resolution.value]);
    }

    await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.ISSUE_STATUS_CHANGED,
      entityType: "DISPUTE",
      entityId: disputeId,
      entityReference: current.dispute_reference,
      description: `Issue ${current.dispute_reference} moved from ${current.status} to ${targetStatus}.`,
      metadata: {
        dispute_reference: current.dispute_reference,
        tracking_number: current.tracking_number,
        unit: current.full_unit_code,
        previous_status: current.status,
        new_status: targetStatus,
        ...(assignedHandlerName ? { assigned_staff_user_id: assignedStaffUserId, assigned_handler: assignedHandlerName } : {}),
        ...(isResolved && closureOutcome ? { closure_outcome: closureOutcome } : {}),
        resolved_by_user_id: isResolved ? requester.user_id : null
      }
    });

    const residentNotice = residentIssueStatusNotice(current.status, targetStatus);
    if (residentNotice) {
      envelopes.push(...await persistRecipientNotifications({
        client,
        recipientIds: [current.resident_user_id],
        dispute: current,
        ...residentNotice,
        copy: isResolved
          ? { title: 'Issue closed', message: `Your issue ${current.dispute_reference} has been closed. Open the issue to read the resolution.` }
          : { title: 'Issue in review', message: `Your issue ${current.dispute_reference} is now In Review.` },
        pushVariant: isResolved ? 'ISSUE_CLOSED' : 'ISSUE_REVIEW',
        eventKey: `status-${transitionEvent.rows[0].history_id}`
      }));
    }

    if (targetStatus === "ESCALATED") {
      const actor = (await client.query('SELECT first_name, last_name FROM users WHERE user_id = $1', [requester.user_id])).rows[0];
      const actorName = displayName(actor?.first_name, actor?.last_name) || (requester.role === 'GUARD' ? 'A Guard' : 'An Admin');
      const adminsResult = await client.query(
        `
          SELECT user_id
          FROM users
          WHERE role = 'ADMIN'
            AND status = 'ACTIVE'
          ORDER BY user_id
        `
      );
      envelopes.push(...await persistRecipientNotifications({
        client,
        recipientIds: adminsResult.rows.map((row) => row.user_id),
        dispute: current,
        title: "Issue requires Admin review",
        message: `Issue ${current.dispute_reference} has been escalated by staff.`,
        copy: { title: 'Issue escalated to Admin',
          message: `${actorName} escalated ${current.dispute_reference} (${disputeIssueLabel(current.issue_type)}, unit ${current.full_unit_code}) for Admin review.` },
        pushVariant: 'ISSUE_ESCALATED',
        eventKey: `escalated-admin-${transitionEvent.rows[0].history_id}`
      }));
    }

    await client.query("COMMIT");
    transactionOpen = false;
    deliverNotificationsInBackground(envelopes, 'issue status');
    await emitDisputeChanged(disputeId, "STATUS_CHANGED", residentNotice ? current.resident_user_id : null);
    const updated = await getDisputeRow(disputeId, pool, { viewerId: requester.user_id });
    return {
      message: "Issue status updated successfully.",
      dispute: toSafeDispute(updated, { includePrivateStaffFields: true })
    };
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    if (error.code === '23514' && error.message.includes('ISSUE_HANDLER_LIMIT')) return { error: 'ISSUE_HANDLER_LIMIT' };
    throw error;
  } finally {
    client.release();
  }
}

export async function updateGuardResponse({ requester, disputeId, response }) {
  if (requester?.role !== "GUARD") return { error: "FORBIDDEN" };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const value = normalizeText(response, 4000);
  if (!value) return { error: "GUARD_RESPONSE_REQUIRED" };
  const result = await pool.query(
    `
      UPDATE disputes
      SET guard_response = $1
      WHERE dispute_id = $2
        AND status = 'IN_REVIEW_GUARD'
        AND EXISTS (SELECT 1 FROM dispute_collaborators dc
          WHERE dc.dispute_id = disputes.dispute_id AND dc.user_id = $3 AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL)
      RETURNING dispute_id
    `,
    [value, disputeId, requester.user_id]
  );
  if (!result.rows[0]) return { error: "RESPONSE_UPDATE_NOT_ALLOWED" };
  const dispute = await getDisputeRow(disputeId);
  await recordAuditLogSafely({
    actor: requester,
    action: AUDIT_ACTIONS.DISPUTE_EDITED,
    entityType: "DISPUTE",
    entityId: disputeId,
    entityReference: dispute?.dispute_reference,
    description: `Guard response was updated for issue ${dispute?.dispute_reference || disputeId}.`,
    metadata: {
      dispute_reference: dispute?.dispute_reference,
      tracking_number: dispute?.tracking_number,
      unit: dispute?.full_unit_code,
      main_trail: false,
      changed_fields: ["guard_response"]
    }
  });
  await emitDisputeChanged(disputeId, "GUARD_RESPONSE_UPDATED");
  return { message: "Guard response updated successfully." };
}

export async function updateAdminResolutionNotes({ requester, disputeId, notes }) {
  if (requester?.role !== "ADMIN") return { error: "FORBIDDEN" };
  if (!isUuid(disputeId)) return { error: "INVALID_DISPUTE_ID" };
  const value = normalizeText(notes, 4000);
  if (!value) return { error: "ADMIN_NOTES_REQUIRED" };
  const result = await pool.query(
    `
      UPDATE disputes
      SET admin_resolution_notes = $1
      WHERE dispute_id = $2
        AND (
          (status = 'IN_REVIEW_ADMIN' AND EXISTS (SELECT 1 FROM dispute_collaborators dc
            WHERE dc.dispute_id = disputes.dispute_id AND dc.user_id = $3 AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL))
          OR (status = 'RESOLVED' AND resolved_by_user_id = $3)
        )
      RETURNING dispute_id
    `,
    [value, disputeId, requester.user_id]
  );
  if (!result.rows[0]) return { error: "NOTES_UPDATE_NOT_ALLOWED" };
  const dispute = await getDisputeRow(disputeId);
  await recordAuditLogSafely({
    actor: requester,
    action: AUDIT_ACTIONS.DISPUTE_EDITED,
    entityType: "DISPUTE",
    entityId: disputeId,
    entityReference: dispute?.dispute_reference,
    description: `Admin resolution notes were updated for issue ${dispute?.dispute_reference || disputeId}.`,
    metadata: {
      dispute_reference: dispute?.dispute_reference,
      tracking_number: dispute?.tracking_number,
      unit: dispute?.full_unit_code,
      main_trail: false,
      changed_fields: ["admin_resolution_notes"]
    }
  });
  await emitDisputeChanged(disputeId, "ADMIN_NOTES_UPDATED");
  return { message: "Admin resolution notes updated successfully." };
}
