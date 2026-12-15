import { pool } from "../db/pool.js";
import { auditActionCategory, auditActorName, auditDayKey, auditLabel, auditSummary, malaysiaAuditTime } from "../../shared/auditPresentation.mjs";
import { maskedLoginEmail } from '../utils/loginAudit.js';

export const AUDIT_ACTIONS = Object.freeze({
  COURIER_ADDED: 'Courier Company Added',
  COURIER_UPDATED: 'Courier Company Updated',
  DATA_EXPORTED: 'Data Exported',
  ADMIN_ACCOUNT_CREATED: 'Admin Account Created',
  USER_ACCOUNT_CREATED: 'User Account Created',
  USER_DETAILS_EDITED: 'User Details Edited',
  ACCOUNT_REACTIVATED: 'Account Reactivated',
  ACTIVATION_EMAIL_RESENT: 'Activation Email Resent',
  LOGIN_SUCCESSFUL: 'Login Successful',
  LOGIN_FAILED: 'Login Failed',
  LOGGED_OUT: 'Logged Out',
  DEVICE_SIGNED_OUT: 'Device Signed Out',
  CONDOMINIUM_INFORMATION_UPDATED: 'Condominium Information Updated',
  AI_ASSISTANT_SETTINGS_UPDATED: 'AI Assistant Settings Updated',
  COLLECTION_POLICY_UPDATED: 'Collection Policy Updated',
  INVESTIGATION_OPENED: "Investigation Opened",
  INVESTIGATION_NOTE_ADDED: "Investigation Note Added",
  INVESTIGATION_STATUS_CHANGED: "Investigation Status Changed",
  PARCEL_REGISTERED: "Parcel Registered",
  PARCEL_EDITED: "Parcel Edited",
  PARCEL_DETAILS_EDITED: 'Parcel Details Edited',
  PARCEL_TRACKING_CHANGED: 'Tracking Number Changed',
  PARCEL_UNIT_REASSIGNED: 'Unit Reassigned',
  BARCODE_MISMATCH: 'Barcode Mismatch',
  PARCEL_DELETED: "Parcel Deleted",
  PARCEL_COLLECTED: "Parcel Collected",
  PARCEL_COLLECTION_CORRECTED: "Parcel Collection Corrected",
  PARCEL_REMINDER_SENT: "Parcel Reminder Sent",
  COLLECTION_VERIFICATION_STARTED: "Collection Verification Started",
  COLLECTION_PARCEL_REQUESTED: "Collection Parcel Addition Requested",
  COLLECTION_PARCEL_ACCEPTED: "Collection Parcel Addition Accepted",
  COLLECTION_PARCEL_DECLINED: "Collection Parcel Addition Declined",
  COLLECTION_PARCEL_REMOVED: "Collection Parcel Removed",
  BARCODE_VERIFICATION_SUCCEEDED: "Barcode Verification Succeeded",
  BARCODE_VERIFICATION_FAILED: "Barcode Verification Failed",
  COLLECTION_PHOTO_UPLOADED: "Collection Photo Uploaded",
  COLLECTION_PHOTO_REPLACED: "Collection Photo Replaced",
  COLLECTION_VERIFICATION_CANCELLED: "Verification Session Cancelled",
  COLLECTION_VERIFICATION_EXPIRED: "Verification Session Expired",
  RESIDENT_COLLECTION_CONFIRMED: "Resident Confirmed Collection",
  COLLECTION_COMPLETED: "Collection Completed",
  PARCEL_ROOM_CREATED: "Parcel Room Created",
  PARCEL_ROOM_UPDATED: "Parcel Room Updated",
  PARCEL_ROOM_ACTIVATED: "Parcel Room Activated",
  PARCEL_ROOM_DEACTIVATED: "Parcel Room Deactivated",
  PARCEL_ROOM_ASSIGNMENT_CHANGED: "Parcel Room Assignment Changed",
  DISPUTE_RAISED: "Dispute Raised",
  DISPUTE_EDITED: "Dispute Edited",
  DISPUTE_DELETED: "Dispute Deleted",
  GUARD_REVIEW_STARTED: "Guard Review Started",
  DISPUTE_ESCALATED: "Dispute Escalated",
  ADMIN_REVIEW_STARTED: "Admin Review Started",
  DISPUTE_RESOLVED: "Dispute Resolved",
  DISPUTE_MESSAGE_SENT: "Dispute Message Sent",
  ISSUE_STATUS_CHANGED: 'Issue Status Changed',
  ISSUE_HANDLERS_CHANGED: 'Issue Handlers Changed',
  ACCOUNT_CREATED: "Account Created",
  ACCOUNT_UPDATED: "Account Updated",
  ACCOUNT_ACTIVATED: "Account Activated",
  ACCOUNT_DEACTIVATED: "Account Deactivated",
  LOGIN: "Login",
  LOGOUT: "Logout",
  PASSWORD_CHANGED: "Password Changed",
  PASSWORD_RESET_COMPLETED: "Password Reset Completed",
  EMAIL_CHANGED: "Email Changed",
  EMAIL_CHANGE_REQUESTED: 'Email Change Requested',
  EMAIL_CHANGE_RESENT: 'Email Change Link Resent',
  EMAIL_CHANGE_CANCELLED: 'Email Change Cancelled'
});

const ACTION_SET = new Set(Object.values(AUDIT_ACTIONS));
const MAIN_ACTION_LABELS = new Map([
  [AUDIT_ACTIONS.PARCEL_ROOM_ASSIGNMENT_CHANGED, 'Parcel Room Changed'],
  [AUDIT_ACTIONS.PARCEL_COLLECTION_CORRECTED, 'Collection Reversed'],
  [AUDIT_ACTIONS.COLLECTION_VERIFICATION_CANCELLED, 'Collection Cancelled'],
  [AUDIT_ACTIONS.DISPUTE_RAISED, 'Issue Reported'],
  [AUDIT_ACTIONS.DISPUTE_EDITED, 'Issue Updated'],
  [AUDIT_ACTIONS.DISPUTE_DELETED, 'Issue Withdrawn'],
  [AUDIT_ACTIONS.GUARD_REVIEW_STARTED, AUDIT_ACTIONS.ISSUE_STATUS_CHANGED],
  [AUDIT_ACTIONS.DISPUTE_ESCALATED, AUDIT_ACTIONS.ISSUE_STATUS_CHANGED],
  [AUDIT_ACTIONS.ADMIN_REVIEW_STARTED, AUDIT_ACTIONS.ISSUE_STATUS_CHANGED],
  [AUDIT_ACTIONS.DISPUTE_RESOLVED, AUDIT_ACTIONS.ISSUE_STATUS_CHANGED],
  [AUDIT_ACTIONS.PARCEL_ROOM_ACTIVATED, 'Parcel Room Status Changed'],
  [AUDIT_ACTIONS.PARCEL_ROOM_DEACTIVATED, 'Parcel Room Status Changed']
]);
const mainAction = action => MAIN_ACTION_LABELS.get(action) || action;
const ACTION_SEARCH_NAMES = [...ACTION_SET].map(action => [
  action, [action, auditLabel(mainAction(action))].map(name => name.toLowerCase())
]);
const storedActions = label => [...new Set([
  ...(ACTION_SET.has(label) ? [label] : []),
  ...[...MAIN_ACTION_LABELS].filter(([, shown]) => shown === label).map(([stored]) => stored)
])];
const PARCEL_ACTIONS = [
  AUDIT_ACTIONS.PARCEL_REGISTERED, AUDIT_ACTIONS.PARCEL_EDITED, AUDIT_ACTIONS.PARCEL_DETAILS_EDITED,
  AUDIT_ACTIONS.PARCEL_TRACKING_CHANGED, AUDIT_ACTIONS.PARCEL_UNIT_REASSIGNED,
  AUDIT_ACTIONS.PARCEL_ROOM_ASSIGNMENT_CHANGED, AUDIT_ACTIONS.PARCEL_DELETED
];
const COLLECTION_ACTIONS = [
  AUDIT_ACTIONS.BARCODE_MISMATCH, AUDIT_ACTIONS.COLLECTION_VERIFICATION_CANCELLED, AUDIT_ACTIONS.COLLECTION_COMPLETED
];
const ISSUE_ACTIONS = [
  AUDIT_ACTIONS.DISPUTE_RAISED, AUDIT_ACTIONS.DISPUTE_EDITED, AUDIT_ACTIONS.DISPUTE_DELETED,
  AUDIT_ACTIONS.GUARD_REVIEW_STARTED, AUDIT_ACTIONS.DISPUTE_ESCALATED, AUDIT_ACTIONS.ADMIN_REVIEW_STARTED,
  AUDIT_ACTIONS.DISPUTE_RESOLVED, AUDIT_ACTIONS.ISSUE_STATUS_CHANGED, AUDIT_ACTIONS.ISSUE_HANDLERS_CHANGED
];
const COURIER_ACTIONS = [AUDIT_ACTIONS.COURIER_ADDED, AUDIT_ACTIONS.COURIER_UPDATED];
const HISTORY_ONLY_ACTIONS = [
  AUDIT_ACTIONS.PARCEL_COLLECTED, AUDIT_ACTIONS.PARCEL_REMINDER_SENT, AUDIT_ACTIONS.COLLECTION_VERIFICATION_STARTED,
  AUDIT_ACTIONS.COLLECTION_PARCEL_REQUESTED, AUDIT_ACTIONS.COLLECTION_PARCEL_ACCEPTED, AUDIT_ACTIONS.COLLECTION_PARCEL_DECLINED,
  AUDIT_ACTIONS.COLLECTION_PARCEL_REMOVED, AUDIT_ACTIONS.BARCODE_VERIFICATION_SUCCEEDED, AUDIT_ACTIONS.BARCODE_VERIFICATION_FAILED,
  AUDIT_ACTIONS.COLLECTION_PHOTO_UPLOADED, AUDIT_ACTIONS.COLLECTION_PHOTO_REPLACED,
  AUDIT_ACTIONS.COLLECTION_VERIFICATION_EXPIRED, AUDIT_ACTIONS.RESIDENT_COLLECTION_CONFIRMED,
  AUDIT_ACTIONS.DISPUTE_MESSAGE_SENT, AUDIT_ACTIONS.INVESTIGATION_NOTE_ADDED,
  AUDIT_ACTIONS.INVESTIGATION_OPENED, AUDIT_ACTIONS.INVESTIGATION_STATUS_CHANGED
];
const FILTER_ROLES = new Set(['SUPER_ADMIN', "ADMIN", "GUARD", "RESIDENT", "SYSTEM", "UNAUTHENTICATED"]);
const ACCOUNT_ACTIONS = [AUDIT_ACTIONS.ACCOUNT_CREATED, AUDIT_ACTIONS.ACCOUNT_UPDATED,
  AUDIT_ACTIONS.ADMIN_ACCOUNT_CREATED, AUDIT_ACTIONS.USER_ACCOUNT_CREATED, AUDIT_ACTIONS.USER_DETAILS_EDITED,
  AUDIT_ACTIONS.ACCOUNT_ACTIVATED, AUDIT_ACTIONS.ACCOUNT_DEACTIVATED, AUDIT_ACTIONS.ACCOUNT_REACTIVATED,
  AUDIT_ACTIONS.ACTIVATION_EMAIL_RESENT, AUDIT_ACTIONS.EMAIL_CHANGE_REQUESTED, AUDIT_ACTIONS.EMAIL_CHANGE_RESENT,
  AUDIT_ACTIONS.EMAIL_CHANGE_CANCELLED];
const GUARD_OPERATIONAL_ACTIONS = Object.freeze([
  ...PARCEL_ACTIONS,
  ...COLLECTION_ACTIONS,
  AUDIT_ACTIONS.PARCEL_COLLECTION_CORRECTED,
  ...ISSUE_ACTIONS,
  ...COURIER_ACTIONS
]);
const OWN_AUTH_ACTIONS = Object.freeze([
  AUDIT_ACTIONS.LOGIN,
  AUDIT_ACTIONS.LOGOUT,
  AUDIT_ACTIONS.LOGIN_SUCCESSFUL,
  AUDIT_ACTIONS.LOGIN_FAILED,
  AUDIT_ACTIONS.LOGGED_OUT,
  AUDIT_ACTIONS.DEVICE_SIGNED_OUT,
  AUDIT_ACTIONS.PASSWORD_CHANGED,
  AUDIT_ACTIONS.PASSWORD_RESET_COMPLETED,
  AUDIT_ACTIONS.EMAIL_CHANGED
]);
const SENSITIVE_KEY_PATTERN = /(password|token|secret|hash|vapid|smtp|evidence|message)/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeText(value, maximum = 500) {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

function sanitizeValue(value, depth = 0) {
  if (depth > 3 || value === undefined) return undefined;
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return value.slice(0, 500);
  if (Array.isArray(value)) {
    return value.slice(0, 30).map((item) => sanitizeValue(item, depth + 1)).filter((item) => item !== undefined);
  }
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SENSITIVE_KEY_PATTERN.test(key))
        .map(([key, item]) => [key, sanitizeValue(item, depth + 1)])
        .filter(([, item]) => item !== undefined)
    );
  }
  return undefined;
}

function sanitizeMetadata(metadata) {
  const sanitized = sanitizeValue(metadata || {});
  return sanitized && !Array.isArray(sanitized) && typeof sanitized === "object" ? sanitized : {};
}

function normalizeActor(actor, action) {
  if (action === AUDIT_ACTIONS.LOGIN_FAILED && !actor) return { userId: null, role: 'UNAUTHENTICATED' };
  if (!actor) return { userId: null, role: "SYSTEM" };
  const role = normalizeText(actor.role, 20).toUpperCase();
  if (!FILTER_ROLES.has(role) || role === 'UNAUTHENTICATED' || !UUID_PATTERN.test(actor.user_id || "")) return null;
  return { userId: actor.user_id, role };
}

export async function recordAuditLog({
  client = pool,
  actor = null,
  action,
  entityType,
  entityId = null,
  entityReference = null,
  description,
  metadata = {}
}) {
  const normalizedActor = normalizeActor(actor, action);
  if (!normalizedActor) return { skipped: true };

  const normalizedAction = normalizeText(action, 80);
  const normalizedEntityType = normalizeText(entityType, 40).toUpperCase();
  const normalizedDescription = normalizeText(description, 2000);
  if (!ACTION_SET.has(normalizedAction)) throw new Error(`Unsupported audit action: ${normalizedAction}`);
  if (!normalizedEntityType || !normalizedDescription) throw new Error("Audit entity type and description are required.");
  if (entityId && !UUID_PATTERN.test(entityId)) throw new Error("Audit entity ID must be a UUID.");

  const safeMetadata = sanitizeMetadata(metadata);
  if ([AUDIT_ACTIONS.COLLECTION_COMPLETED, AUDIT_ACTIONS.COLLECTION_VERIFICATION_CANCELLED].includes(normalizedAction)
    && Array.isArray(metadata?.parcel_tracking_numbers)) {
    safeMetadata.parcel_tracking_numbers = metadata.parcel_tracking_numbers
      .map(number => normalizeText(number, 500)).filter(Boolean);
  }
  const result = await client.query(
    `
      INSERT INTO audit_logs (
        actor_user_id, actor_role, action, entity_type, entity_id,
        entity_reference, description, metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      RETURNING audit_log_id, created_at
    `,
    [
      normalizedActor.userId,
      normalizedActor.role,
      normalizedAction,
      normalizedEntityType,
      entityId,
      normalizeText(entityReference, 255) || null,
      normalizedDescription,
      JSON.stringify(safeMetadata)
    ]
  );
  return { auditLog: result.rows[0] };
}

export async function recordAuditLogSafely(input) {
  try {
    return await recordAuditLog(input);
  } catch (error) {
    console.error("Audit log write failed:", error.message);
    return { error: "AUDIT_WRITE_FAILED" };
  }
}

function positiveInteger(value, fallback, maximum) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

function normalizeActions(value) {
  const raw = Array.isArray(value) ? value : value ? [value] : [];
  const actions = raw.flatMap((item) => String(item).split(",")).map((item) => item.trim()).filter(Boolean);
  return [...new Set(actions)];
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

function buildAuditQuery({ requester, filters = {} }) {
  if (!requester || !['SUPER_ADMIN', "ADMIN", "GUARD"].includes(requester.role)) return { error: "FORBIDDEN" };

  const where = [];
  const params = [];
  const add = (value) => { params.push(value); return `$${params.length}`; };

  // Historic self-profile edits are retained in storage but excluded from the main trail.
  where.push("NOT (al.action='Account Updated' AND al.actor_user_id IS NOT NULL AND al.actor_user_id IS NOT DISTINCT FROM al.entity_id)");
  where.push(`NOT (al.action=ANY(${add(HISTORY_ONLY_ACTIONS)}::text[])) AND COALESCE(al.metadata->>'main_trail','true') <> 'false'`);
  // Old staff notes and collaboration entries reused the resident edit label.
  where.push("NOT (al.action='Dispute Edited' AND al.actor_role<>'RESIDENT')");
  if (requester.role === "GUARD") {
    where.push(`al.action=ANY(${add(GUARD_OPERATIONAL_ACTIONS)}::text[]) AND (
      al.entity_type='PARCEL' OR NOT (al.action=ANY(${add(PARCEL_ACTIONS)}::text[])))`);
  } else {
    const accounts = add(ACCOUNT_ACTIONS), auth = add(OWN_AUTH_ACTIONS), viewer = add(requester.user_id || null);
    const targetRole = `COALESCE(al.metadata->>'account_role', (SELECT managed.role FROM users managed WHERE managed.user_id=al.entity_id), al.actor_role)`;
    const accountScope = requester.role === 'SUPER_ADMIN' ? `${targetRole}='ADMIN'` : `${targetRole} IN ('GUARD','RESIDENT')`;
    const self = `(CASE WHEN al.action='Login Failed' THEN al.entity_id ELSE al.actor_user_id END)=${viewer}::uuid`;
    const unmatched = requester.role === 'SUPER_ADMIN' ? " OR (al.action='Login Failed' AND al.entity_id IS NULL)" : '';
    const managed = `((al.action=ANY(${accounts}::text[]) AND (${accountScope}
      OR (al.action='Account Activated' AND al.actor_user_id=al.entity_id AND ${self})))
      OR (al.action=ANY(${auth}::text[]) AND (${accountScope} OR ${self}${unmatched})))`;
    if (requester.role === 'SUPER_ADMIN') {
      where.push(`(${managed} OR (
        al.action=${add(AUDIT_ACTIONS.DATA_EXPORTED)} AND al.actor_role='SUPER_ADMIN' AND al.actor_user_id=${viewer}::uuid))`);
    } else {
      where.push(`al.action<>${add(AUDIT_ACTIONS.ADMIN_ACCOUNT_CREATED)}`);
      where.push(`(${managed} OR
        (NOT (al.action=ANY(${accounts}::text[]) OR al.action=ANY(${auth}::text[]))
         AND al.actor_role<>'SUPER_ADMIN' AND COALESCE(al.metadata->>'account_role','')<>'SUPER_ADMIN'))`);
    }
  }

  const search = normalizeText(filters.search, 120).toLowerCase();
  let searchSql = '';
  if (search) {
    const pattern = add(`%${search}%`);
    const matchingActions = ACTION_SEARCH_NAMES.filter(([, names]) => names.some(name => name.includes(search))).map(([action]) => action);
    const actionMatch = matchingActions.length ? `OR al.action = ANY(${add(matchingActions)}::text[])` : '';
    searchSql = `(
      al.description ILIKE ${pattern}
      ${actionMatch}
      OR COALESCE(al.entity_reference, '') ILIKE ${pattern}
      OR REPLACE(al.actor_role::text, '_', ' ') ILIKE ${pattern}
      OR (al.actor_role <> 'RESIDENT' AND CONCAT_WS(' ', actor.first_name, actor.last_name) ILIKE ${pattern})
      OR (al.actor_role <> 'RESIDENT' AND COALESCE(actor.email, '') ILIKE ${pattern})
      OR COALESCE(actor_unit.full_unit_code, '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'tracking_number', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'dispute_reference', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'unit', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'account_name', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'device', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'courier', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->'changes'->'unit'->>'before', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->'changes'->'tracking_number'->>'before', '') ILIKE ${pattern}
      OR COALESCE(al.metadata->>'expected_tracking_number', '') ILIKE ${pattern}
    )`;
  }

  const { date, from, to } = filters;
  if (date !== undefined || from !== undefined || to !== undefined) {
    const start = date ?? from, end = date ?? to;
    if ((date !== undefined && (from !== undefined || to !== undefined))
      || typeof start !== 'string' || typeof end !== 'string'
      || !isValidIsoDate(start) || !isValidIsoDate(end) || start > end) return { error: 'INVALID_DATE' };
    where.push(`al.created_at >= (${add(start)}::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
      AND al.created_at < ((${add(end)}::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`);
  }

  const selectedActions = normalizeActions(filters.action ?? filters.actions);
  if (selectedActions.some(action => !storedActions(action).length)) return { error: "INVALID_ACTION" };
  const actions = [...new Set(selectedActions.flatMap(storedActions))];
  if (actions.length > 0) where.push(`al.action = ANY(${add(actions)}::text[])`);

  const role = normalizeText(filters.role, 20).toUpperCase().replaceAll(" ", "_");
  if (role && !["ALL", "ALL_ROLES"].includes(role)) {
    if (!FILTER_ROLES.has(role) || (role === 'SUPER_ADMIN' && requester.role !== 'SUPER_ADMIN')) return { error: "INVALID_ROLE" };
    where.push(`al.actor_role = ${add(role)}`);
  }

  const page = positiveInteger(filters.page, 1, 100000);
  const limit = positiveInteger(filters.limit, 20, 100);
  return { whereSql: `WHERE ${where.join(" AND ")}`, params, page, limit, search, searchSql };
}

const AUDIT_SELECT = `
  al.audit_log_id,
  al.actor_user_id,
  al.actor_role,
  al.action,
  al.entity_type,
  al.entity_id,
  al.entity_reference,
  al.description,
  al.metadata,
  al.created_at,
  actor.first_name AS actor_first_name,
  actor.last_name AS actor_last_name,
  actor.email AS actor_email,
  actor_unit.full_unit_code AS actor_unit
`;
const AUDIT_FROM = `
  FROM audit_logs al
  LEFT JOIN users actor ON actor.user_id = al.actor_user_id
  LEFT JOIN units actor_unit ON al.actor_role = 'RESIDENT' AND actor_unit.unit_id = actor.unit_id
`;
const AUDIT_ORDER = 'ORDER BY al.created_at DESC, al.audit_log_id DESC';
const AUDIT_BATCH_SIZE = 500;

function toAuditLog(row) {
  const name = [row.actor_first_name, row.actor_last_name].filter(Boolean).join(" ");
  const metadata = { ...row.metadata };
  const loginFailed = row.action === AUDIT_ACTIONS.LOGIN_FAILED;
  let reference = row.entity_reference;
  if (loginFailed && !row.entity_id && !/^[a-z0-9]{0,2}\*\*\*@[^@\s]+$/i.test(reference || '')) {
    reference = maskedLoginEmail(reference || '');
  }
  if (row.entity_type === 'PARCEL') {
    delete metadata.registration_photo;
    if (metadata.changes?.delivery_person_contact) {
      const { delivery_person_contact, ...changes } = metadata.changes;
      metadata.changes = { ...changes, delivery_contact_changed: true };
    }
    if (metadata.previous_collection) {
      const { photo_filename, photo_mime_type, ...previous } = metadata.previous_collection;
      metadata.previous_collection = previous;
    }
  }
  return {
    audit_log_id: row.audit_log_id,
    actor: loginFailed ? { user_id: null, name: 'Unauthenticated', email: null, role: 'UNAUTHENTICATED' }
      : ['SYSTEM', 'UNAUTHENTICATED'].includes(row.actor_role)
      ? { user_id: null, name: row.actor_role === 'SYSTEM' ? 'System' : 'Unauthenticated', email: null, role: row.actor_role } : {
      user_id: row.actor_user_id,
      name: row.actor_role === 'RESIDENT' ? row.actor_unit || 'Unit not recorded' : name || row.actor_email,
      email: row.actor_role === 'RESIDENT' ? null : row.actor_email,
      ...(row.actor_role === 'RESIDENT' ? { unit: row.actor_unit || null } : {}),
      role: row.actor_role
    },
    action: mainAction(row.action),
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    entity_reference: reference,
    description: row.description,
    metadata,
    created_at: row.created_at
  };
}

async function* matchingAuditLogs(query) {
  let cursor;
  const searchProjection = query.search ? `, ${query.searchSql} AS matches_fields` : '';
  // Match rendered summaries only after applying server-side visibility and filters.
  for (;;) {
    const params = [...query.params, AUDIT_BATCH_SIZE];
    const cursorSql = cursor
      ? `AND (al.created_at, al.audit_log_id) < ($${params.length + 1}::timestamptz, $${params.length + 2}::uuid)`
      : '';
    if (cursor) params.push(cursor.cursor_time, cursor.audit_log_id);
    const { rows } = await pool.query(
      `SELECT ${AUDIT_SELECT}, al.created_at::text AS cursor_time${searchProjection}
       ${AUDIT_FROM} ${query.whereSql} ${cursorSql} ${AUDIT_ORDER} LIMIT $${query.params.length + 1}`,
      params
    );
    for (const row of rows) {
      const log = toAuditLog(row);
      if (!query.search || row.matches_fields || auditSummary(log).toLowerCase().includes(query.search)) yield log;
    }
    if (rows.length < AUDIT_BATCH_SIZE) return;
    cursor = rows.at(-1);
  }
}

async function readAuditPage(query) {
  const offset = (query.page - 1) * query.limit;
  if (query.search) {
    const logs = [];
    let total = 0;
    for await (const log of matchingAuditLogs(query)) {
      if (total >= offset && logs.length < query.limit) logs.push(log);
      total++;
    }
    return { logs, total };
  }
  const result = await pool.query(
    `
      SELECT ${AUDIT_SELECT}, COUNT(*) OVER()::integer AS total_count
      ${AUDIT_FROM}
      ${query.whereSql}
      ${AUDIT_ORDER}
      LIMIT $${query.params.length + 1} OFFSET $${query.params.length + 2}
    `,
    [...query.params, query.limit, offset]
  );
  if (offset > 0 && result.rows.length === 0) {
    // An empty offset page has no row carrying the window count.
    const { rows: [count] } = await pool.query(
      `SELECT COUNT(*) AS total_count ${AUDIT_FROM} ${query.whereSql}`, query.params
    );
    return { logs: [], total: Number(count.total_count) };
  }
  return { logs: result.rows.map(toAuditLog), total: Number(result.rows[0]?.total_count || 0) };
}

export async function listAuditLogs({ requester, filters = {} }) {
  const query = buildAuditQuery({ requester, filters });
  if (query.error) return query;
  const { logs, total } = await readAuditPage(query);
  const visibleActions = requester.role === 'SUPER_ADMIN' ? [...ACCOUNT_ACTIONS, ...OWN_AUTH_ACTIONS, AUDIT_ACTIONS.DATA_EXPORTED] : requester.role === "GUARD"
    ? [...GUARD_OPERATIONAL_ACTIONS]
    : Object.values(AUDIT_ACTIONS).filter(action => action !== AUDIT_ACTIONS.ADMIN_ACCOUNT_CREATED && !HISTORY_ONLY_ACTIONS.includes(action));
  return {
    audit_logs: logs,
    pagination: { page: query.page, limit: query.limit, total, total_pages: Math.ceil(total / query.limit) },
    filter_options: { actions: [...new Set(visibleActions.map(mainAction))], roles: requester.role === 'SUPER_ADMIN' ? ['SUPER_ADMIN', 'ADMIN', 'UNAUTHENTICATED']
      : ['ADMIN', 'GUARD', 'RESIDENT', 'SYSTEM', ...(requester.role === 'ADMIN' ? ['UNAUTHENTICATED'] : [])] }
  };
}

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function exportAuditLogsCsv({ requester, filters = {} }) {
  if (!['SUPER_ADMIN', 'ADMIN'].includes(requester?.role)) return { error: "EXPORT_FORBIDDEN" };
  const query = buildAuditQuery({ requester, filters });
  if (query.error) return query;
  const header = ["Date", "Time", "Category", "Action", "Performed by", "Role", "Summary"];
  const lines = [header.map(csvCell).join(",")];
  for await (const row of matchingAuditLogs(query)) {
    lines.push([
      auditDayKey(row.created_at), malaysiaAuditTime(row.created_at, { seconds: true }),
      auditActionCategory(row.action), auditLabel(row.action), auditActorName(row.actor), auditLabel(row.actor.role),
      auditSummary(row)
    ].map(csvCell).join(","));
  }
  return { csv: lines.join("\n"), count: lines.length - 1 };
}

