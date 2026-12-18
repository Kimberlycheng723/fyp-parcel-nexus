import { pool } from "../db/pool.js";
import { readCollectionPolicy } from './collectionPolicy.service.js';
import { normalizeOptionalString, normalizeRequiredString } from "../utils/userValidation.js";
import { AUDIT_ACTIONS, recordAuditLog } from "./audit.service.js";
import { validateParcelRoomId } from "../utils/parcelRoomValidation.js";
import { getActiveParcelRoomForAssignment } from "./parcelRoom.service.js";
import { validateCollectionDateFilter } from "../utils/parcelCollectionDateFilter.js";
import { parcelSorting } from '../utils/parcelSorting.js';
import { correctParcelCollection, validateCollectionCorrection } from './parcelCollectionCorrection.service.js';
import { deliverNotificationsInBackground, persistParcelLifecycleNotice, persistParcelRoomChangeNotification, persistParcelUnitChangeNotifications } from './notification.service.js';

const MANAGEMENT_ROLES = ["ADMIN", "GUARD"];
const EXPORT_ROLES = ["ADMIN"];
const DELETE_ROLES = ["ADMIN"];
const STORED_STATUSES = ["PENDING_COLLECTION", "COLLECTED"];
const DISPLAY_STATUSES = ["PENDING_COLLECTION", "OVERDUE", "COLLECTED", "UNCOLLECTED"];

const PARCEL_DETAIL_COLUMNS = `
  p.parcel_id,
  p.parcel_room_id,
  room.name AS parcel_room_name,
  p.tracking_number,
  p.courier_id,
  p.unit_id,
  p.resident_user_id,
  p.registered_by,
  p.delivery_person_contact,
  p.parcel_photo_url,
  p.status,
  p.collection_deadline,
  p.collected_at,
  p.created_at,
  p.updated_at,
  p.deleted_at,
  p.deleted_by,
  (p.status IN ('PENDING', 'PENDING_COLLECTION')
    AND p.collection_deadline IS NOT NULL
    AND p.collection_deadline < NOW()) AS is_overdue,
  CASE
    WHEN p.status = 'COLLECTED' THEN 'COLLECTED'
    WHEN p.status IN ('PENDING', 'PENDING_COLLECTION')
      AND p.collection_deadline IS NOT NULL
      AND p.collection_deadline < NOW()
      THEN 'OVERDUE'
    WHEN p.status IN ('PENDING', 'PENDING_COLLECTION') THEN 'PENDING_COLLECTION'
    ELSE p.status
  END AS display_status,
  u.block,
  u.floor,
  u.unit_number,
  u.full_unit_code,
  c.courier_name,
  c.courier_code,
  c.contact_number AS courier_contact_number,
  c.badge_color AS courier_badge_color,
  c.status AS courier_status,
  registered_user.user_id AS registered_user_id,
  registered_user.first_name AS registered_user_first_name,
  registered_user.last_name AS registered_user_last_name,
  registered_user.email AS registered_user_email,
  registered_user.role AS registered_user_role,
  deleted_user.user_id AS deleted_user_id,
  deleted_user.first_name AS deleted_user_first_name,
  deleted_user.last_name AS deleted_user_last_name,
  deleted_user.email AS deleted_user_email,
  deleted_user.role AS deleted_user_role
`;

const PARCEL_JOINS = `
  INNER JOIN units u ON u.unit_id = p.unit_id
  INNER JOIN courier_companies c ON c.courier_id = p.courier_id
  INNER JOIN users registered_user ON registered_user.user_id = p.registered_by
  LEFT JOIN users deleted_user ON deleted_user.user_id = p.deleted_by
  LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
`;

function canManageParcels(role) {
  return MANAGEMENT_ROLES.includes(role);
}

function canExportParcels(role) {
  return EXPORT_ROLES.includes(role);
}

function canDeleteParcels(role) {
  return DELETE_ROLES.includes(role);
}

function normalizeParcelStatus(status) {
  const normalized = normalizeRequiredString(status).toUpperCase();

  if (normalized === "PENDING") {
    return "PENDING_COLLECTION";
  }

  return normalized;
}

function toPositiveInteger(value, fallback, max) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }

  return Math.min(Math.floor(parsed), max);
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function toSafeUser(row, prefix) {
  const userId = row[`${prefix}_user_id`];

  if (!userId) {
    return null;
  }

  return {
    user_id: userId,
    first_name: row[`${prefix}_user_first_name`],
    last_name: row[`${prefix}_user_last_name`],
    email: row[`${prefix}_user_email`],
    role: row[`${prefix}_user_role`]
  };
}

function toSafeParcel(row, { includeDeleted = false } = {}) {
  const safeParcel = {
    parcel_id: row.parcel_id,
    parcel_room_id: row.parcel_room_id,
    parcel_room_name: row.parcel_room_name,
    tracking_number: row.tracking_number,
    status: row.status === "PENDING" ? "PENDING_COLLECTION" : row.status,
    display_status: row.display_status,
    is_overdue: Boolean(row.is_overdue),
    parcel_photo_url: row.parcel_photo_url,
    delivery_person_contact: row.delivery_person_contact,
    collection_deadline: row.collection_deadline,
    collected_at: row.collected_at,
    created_at: row.created_at,
    registered_at: row.created_at,
    updated_at: row.updated_at,
    unit_id: row.unit_id,
    unit: {
      unit_id: row.unit_id,
      full_unit_code: row.full_unit_code,
      block: row.block,
      floor: row.floor,
      unit_number: row.unit_number
    },
    courier_id: row.courier_id,
    courier: {
      courier_id: row.courier_id,
      courier_name: row.courier_name,
      courier_code: row.courier_code,
      contact_number: row.courier_contact_number,
      badge_color: row.courier_badge_color,
      status: row.courier_status
    },
    registered_by: row.registered_by,
    registered_by_user: toSafeUser(row, "registered")
  };

  if (includeDeleted) {
    safeParcel.deleted_at = row.deleted_at;
    safeParcel.deleted_by = row.deleted_by;
    safeParcel.deleted_by_user = toSafeUser(row, "deleted");
  }

  return safeParcel;
}

function buildParcelFilters({ filters = {}, requesterRole, forExport = false }) {
  const whereClauses = [];
  const params = [];
  const search = normalizeRequiredString(filters.search);
  const status = normalizeParcelStatus(filters.status || "ALL");
  const includeDeleted = requesterRole === "ADMIN" && String(filters.include_deleted).toLowerCase() === "true";
  const dateFrom = normalizeRequiredString(filters.date_from);
  const dateTo = normalizeRequiredString(filters.date_to);
  const dateRange = normalizeRequiredString(filters.date_range).toLowerCase();
  const collectionDates = validateCollectionDateFilter(filters);
  if (collectionDates.error) return collectionDates;
  const registrationDates = validateCollectionDateFilter({
    ...(filters.date_from !== undefined ? { collected_from: filters.date_from } : {}),
    ...(filters.date_to !== undefined ? { collected_to: filters.date_to } : {})
  });
  if (registrationDates.error) return { error: 'INVALID_REGISTRATION_DATE_FILTER' };
  let parcelRoomId = null;
  if (filters.parcel_room_id !== undefined) {
    if (filters.parcel_room_id === "unassigned") {
      parcelRoomId = "unassigned";
      whereClauses.push("p.parcel_room_id IS NULL");
    } else {
      const validation = validateParcelRoomId(filters.parcel_room_id);
      if (validation.error) return validation;
      parcelRoomId = validation.parcelRoomId;
      params.push(parcelRoomId);
      whereClauses.push(`p.parcel_room_id = $${params.length}`);
    }
  }

  whereClauses.push("p.status <> 'CANCELLED'");
  if (!includeDeleted) {
    whereClauses.push("p.deleted_at IS NULL");
  }
  if (filters.overdue_bucket !== undefined && filters.overdue_bucket !== '') {
    const buckets = { '1-7': [0,7], '8-30': [8,30], '31-60': [31,60], '61-plus': [61,null] };
    if (typeof filters.overdue_bucket !== 'string' || !Object.hasOwn(buckets, filters.overdue_bucket)) return { error: 'INVALID_OVERDUE_BUCKET' };
    const [from,to] = buckets[filters.overdue_bucket];
    whereClauses.push("p.status IN ('PENDING','PENDING_COLLECTION') AND p.collection_deadline < NOW()");
    const age = 'FLOOR(EXTRACT(EPOCH FROM (NOW()-p.collection_deadline))/86400)';
    params.push(from); whereClauses.push(`${age} >= $${params.length}`);
    if (to !== null) { params.push(to); whereClauses.push(`${age} <= $${params.length}`); }
  }

  if (search) {
    params.push(search.toLowerCase());
    const index = params.length;
    whereClauses.push(`
      (
        STRPOS(LOWER(p.tracking_number), $${index}) > 0
        OR STRPOS(LOWER(u.full_unit_code), $${index}) > 0
        OR STRPOS(LOWER(c.courier_name), $${index}) > 0
        OR STRPOS(LOWER(c.courier_code), $${index}) > 0
      )
    `);
  }

  if (status && status !== "ALL") {
    if (!DISPLAY_STATUSES.includes(status)) {
      return { error: "INVALID_STATUS" };
    }

    if (status === 'UNCOLLECTED') {
      whereClauses.push("p.status IN ('PENDING', 'PENDING_COLLECTION')");
    } else if (status === "OVERDUE") {
      whereClauses.push(`
        p.status IN ('PENDING', 'PENDING_COLLECTION')
        AND p.collection_deadline IS NOT NULL
        AND p.collection_deadline < NOW()
      `);
    } else if (status === "PENDING_COLLECTION") {
      whereClauses.push(`
        p.status IN ('PENDING', 'PENDING_COLLECTION')
        AND (
          p.collection_deadline IS NULL
          OR p.collection_deadline >= NOW()
        )
      `);
    } else {
      params.push(status);
      whereClauses.push(`p.status = $${params.length}`);
    }
  }

  if (dateRange && dateRange !== "all") {
    const allowedRanges = {
      last_7_days: "7 days",
      last_30_days: "30 days",
      last_90_days: "90 days"
    };

    if (!allowedRanges[dateRange]) {
      return { error: "INVALID_DATE_RANGE" };
    }

    whereClauses.push(`p.created_at >= NOW() - INTERVAL '${allowedRanges[dateRange]}'`);
  }

  if (dateFrom) {
    params.push(dateFrom);
    whereClauses.push(`p.created_at >= ($${params.length}::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`);
  }

  if (dateTo) {
    params.push(dateTo);
    whereClauses.push(`p.created_at < (($${params.length}::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Kuala_Lumpur')`);
  }

  if (collectionDates.collected_from || collectionDates.collected_to) {
    whereClauses.push("p.status = 'COLLECTED'");
    if (collectionDates.collected_from) {
      params.push(collectionDates.collected_from);
      whereClauses.push(`p.collected_at >= ($${params.length}::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`);
    }
    if (collectionDates.collected_to) {
      params.push(collectionDates.collected_to);
      whereClauses.push(`p.collected_at < (($${params.length}::date + INTERVAL '1 day') AT TIME ZONE 'Asia/Kuala_Lumpur')`);
    }
  }

  return {
    whereSql: whereClauses.length ? `WHERE ${whereClauses.join(" AND ")}` : "",
    params,
    includeDeleted,
    appliedFilters: {
      search: search || null,
      parcel_room_id: parcelRoomId,
      status: status || "ALL",
      date_from: dateFrom || null,
      date_to: dateTo || null,
      date_range: dateRange || null,
      collected_from: collectionDates.collected_from || null,
      collected_to: collectionDates.collected_to || null,
      include_deleted: includeDeleted,
      for_export: forExport
    }
  };
}

async function getParcelRowById(parcelId, { includeDeleted = false, lock = false } = {}, client = pool) {
  if (lock) {
    const locked = await client.query(`SELECT parcel_id FROM parcels WHERE parcel_id = $1
      AND ($2::boolean = TRUE OR deleted_at IS NULL) FOR UPDATE`, [parcelId, includeDeleted]);
    if (!locked.rowCount) return null;
    // Read the latest parcel details after acquiring the lock.
  }
  const result = await client.query(
    `
      SELECT ${PARCEL_DETAIL_COLUMNS}
      FROM parcels p
      ${PARCEL_JOINS}
      WHERE p.parcel_id = $1
        AND ($2::boolean = TRUE OR p.deleted_at IS NULL)
      LIMIT 1
    `,
    [parcelId, includeDeleted]
  );

  return result.rows[0] || null;
}

async function trackingExists(trackingNumber, courierId, excludedParcelId = null, client = pool) {
  const result = await client.query(
    `
      SELECT parcel_id
      FROM parcels
      WHERE LOWER(tracking_number) = LOWER($1)
        AND courier_id = $2
        AND deleted_at IS NULL
        AND ($3::uuid IS NULL OR parcel_id <> $3::uuid)
      LIMIT 1
    `,
    [trackingNumber, courierId, excludedParcelId]
  );

  return Boolean(result.rows[0]);
}

async function activeCourierExists(courierId, client = pool) {
  const result = await client.query(
    `
      SELECT courier_id
      FROM courier_companies
      WHERE courier_id = $1
        AND status = 'ACTIVE'
      LIMIT 1
    `,
    [courierId]
  );

  return Boolean(result.rows[0]);
}

async function unitExists(unitId, client = pool) {
  const result = await client.query(
    `
      SELECT unit_id
      FROM units
      WHERE unit_id = $1
      LIMIT 1
    `,
    [unitId]
  );

  return Boolean(result.rows[0]);
}

export async function getParcelSummary({ requester }) {
  if (!canManageParcels(requester.role)) {
    return { error: "FORBIDDEN" };
  }

  const result = await pool.query(
    `
      SELECT
        COUNT(*)::int AS total_parcels,
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'PENDING_COLLECTION')
        )::int AS pending_collection_parcels,
        COUNT(*) FILTER (
          WHERE status = 'COLLECTED'
        )::int AS collected_parcels,
        COUNT(*) FILTER (
          WHERE status IN ('PENDING', 'PENDING_COLLECTION')
            AND collection_deadline IS NOT NULL
            AND collection_deadline < NOW()
        )::int AS overdue_parcels,
        COUNT(DISTINCT unit_id)::int AS total_units_with_parcels,
        MAX(updated_at) AS last_updated_at
      FROM parcels
      WHERE deleted_at IS NULL
    `
  );

  return result.rows[0];
}

export async function listParcels({ requester, filters = {} }) {
  if (!canManageParcels(requester.role)) {
    return { error: "FORBIDDEN" };
  }

  const filterResult = buildParcelFilters({
    filters,
    requesterRole: requester.role
  });

  if (filterResult.error) {
    return filterResult;
  }

  const sorting = parcelSorting({ ...filters, status: filterResult.appliedFilters.status });
  if (sorting.error) return sorting;
  const page = toPositiveInteger(filters.page, 1, 100000);
  const limit = toPositiveInteger(filters.limit, 10, 100);
  const offset = (page - 1) * limit;
  const params = [...filterResult.params, limit, offset];
  const limitIndex = params.length - 1;
  const offsetIndex = params.length;

  const result = await pool.query(
    `
      SELECT ${PARCEL_DETAIL_COLUMNS}, COUNT(*) OVER() AS total_count
      FROM parcels p
      ${PARCEL_JOINS}
      ${filterResult.whereSql}
      ORDER BY ${sorting.sql}
      LIMIT $${limitIndex}
      OFFSET $${offsetIndex}
    `,
    params
  );

  const total = Number(result.rows[0]?.total_count ?? (page > 1
    ? (await pool.query(`SELECT COUNT(*) AS total_count FROM parcels p ${PARCEL_JOINS}
        ${filterResult.whereSql}`, filterResult.params)).rows[0].total_count
    : 0));
  const totalPages = Math.ceil(total / limit);
  let statusCounts;
  if (filters.status_counts === 'true') {
    const scope = buildParcelFilters({ filters: { ...filters, status: 'ALL' }, requesterRole: requester.role });
    const { rows: [counts] } = await pool.query(`
      SELECT COUNT(*) AS "ALL",
        COUNT(*) FILTER (WHERE p.status IN ('PENDING', 'PENDING_COLLECTION')
          AND (p.collection_deadline IS NULL OR p.collection_deadline >= NOW())) AS "PENDING_COLLECTION",
        COUNT(*) FILTER (WHERE p.status IN ('PENDING', 'PENDING_COLLECTION')
          AND p.collection_deadline < NOW()) AS "OVERDUE",
        COUNT(*) FILTER (WHERE p.status = 'COLLECTED') AS "COLLECTED"
      FROM parcels p
      ${PARCEL_JOINS}
      ${scope.whereSql}
    `, scope.params);
    statusCounts = Object.fromEntries(Object.entries(counts).map(([key, count]) => [key, Number(count)]));
  }

  return {
    data: result.rows.map((row) =>
      toSafeParcel(row, {
        includeDeleted: filterResult.includeDeleted
      })
    ),
    pagination: {
      page,
      limit,
      total,
      total_pages: totalPages,
      has_next: page < totalPages,
      has_prev: page > 1
    },
    filters: { ...filterResult.appliedFilters, sort_by: sorting.sort_by, sort_order: sorting.sort_order },
    ...(statusCounts && { status_counts: statusCounts })
  };
}

export async function getParcelById({ requester, parcelId, includeDeleted = false }) {
  if (!canManageParcels(requester.role)) {
    return { error: "FORBIDDEN" };
  }

  const canIncludeDeleted = requester.role === "ADMIN" && includeDeleted;
  const row = await getParcelRowById(parcelId, {
    includeDeleted: canIncludeDeleted
  });

  if (!row) {
    return { error: "PARCEL_NOT_FOUND" };
  }

  return {
    parcel: toSafeParcel(row, {
      includeDeleted: canIncludeDeleted
    })
  };
}

export async function updateParcel({ requester, parcelId, updates }) {
  if (!canManageParcels(requester.role)) {
    return { error: "FORBIDDEN" };
  }

  if (!updates || typeof updates !== "object" || Array.isArray(updates)) return { error: "INVALID_PARCEL_UPDATES" };
  if (['registered_by', 'registered_by_user', 'created_at', 'registered_at', 'collected_at', 'collection_deadline', 'updated_at']
    .some(field => Object.hasOwn(updates, field))) return { error: 'PARCEL_READ_ONLY_FIELDS' };
  if (Object.hasOwn(updates, 'status') && Object.keys(updates).every(key => ['status', 'reason'].includes(key))) {
    return updateParcelStatus({ requester, parcelId, status: updates.status, reason: updates.reason });
  }
  const hasRoomUpdate = Object.hasOwn(updates, "parcel_room_id");
  const roomValidation = hasRoomUpdate ? validateParcelRoomId(updates.parcel_room_id) : {};
  if (roomValidation.error) return roomValidation;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const reject = async (error) => { await client.query("ROLLBACK"); return { error }; };
    const currentParcel = await getParcelRowById(parcelId, { lock: true }, client);
    if (!currentParcel) return await reject("PARCEL_NOT_FOUND");
    const correctCollection = Object.hasOwn(updates, 'status');
    const correction = correctCollection ? validateCollectionCorrection(currentParcel, updates.status, updates.reason) : null;
    if (correction?.error) return await reject(correction.error);

    const trackingNumber = normalizeRequiredString(updates.tracking_number ?? currentParcel.tracking_number);
    if (trackingNumber !== currentParcel.tracking_number && currentParcel.status === 'COLLECTED') {
      return await reject('COLLECTED_PARCEL_TRACKING_LOCKED');
    }
    const courierId = normalizeRequiredString(updates.courier_id ?? currentParcel.courier_id);
    const unitId = normalizeRequiredString(updates.unit_id ?? currentParcel.unit_id);
    const unitChanged = unitId !== currentParcel.unit_id;
    const resetCollectionDeadline = unitChanged && ['PENDING', 'PENDING_COLLECTION'].includes(currentParcel.status);
    const unitChangeReason = typeof updates.unit_change_reason === 'string' ? updates.unit_change_reason.trim() : '';
    if (unitChanged && !unitChangeReason) return await reject('UNIT_CHANGE_REASON_REQUIRED');
    if (unitChanged && unitChangeReason.length > 500) return await reject('UNIT_CHANGE_REASON_TOO_LONG');
    if (unitChanged) {
      const reservation = await client.query(`SELECT 1 FROM collection_verification_reservations r
        JOIN collection_verification_sessions s USING(session_id) WHERE r.parcel_id=$1
          AND s.status='AWAITING_VERIFICATION' AND s.expires_at>clock_timestamp()`, [parcelId]);
      if (reservation.rowCount) return await reject('PARCEL_COLLECTION_IN_PROGRESS');
    }
    const deliveryPersonContact = normalizeRequiredString(
      updates.delivery_person_contact ?? currentParcel.delivery_person_contact
    );
    const parcelPhotoUrl = updates.parcel_photo_url === null
      ? null : normalizeOptionalString(updates.parcel_photo_url ?? currentParcel.parcel_photo_url);
    if (currentParcel.parcel_photo_url && !parcelPhotoUrl) return await reject('REGISTRATION_PHOTO_REMOVAL_NOT_ALLOWED');
    const roomId = hasRoomUpdate ? roomValidation.parcelRoomId : currentParcel.parcel_room_id;
    const roomChanged = roomId !== currentParcel.parcel_room_id;
    const roomChangeReason = typeof updates.room_change_reason === 'string' ? updates.room_change_reason.trim() : '';
    if (roomChanged && !roomChangeReason) return await reject('ROOM_CHANGE_REASON_REQUIRED');
    if (roomChanged && roomChangeReason.length > 500) return await reject('ROOM_CHANGE_REASON_TOO_LONG');
    if (!trackingNumber) return await reject("TRACKING_NUMBER_REQUIRED");
    if (!courierId || !isUuid(courierId)) return await reject("COURIER_REQUIRED");
    if (!unitId || !isUuid(unitId)) return await reject("UNIT_REQUIRED");
    if (!deliveryPersonContact) return await reject("DELIVERY_CONTACT_REQUIRED");
    if (hasRoomUpdate) {
      const room = await getActiveParcelRoomForAssignment(roomId, client);
      if (room.error) return await reject(room.error);
    }

    if (await trackingExists(trackingNumber, courierId, parcelId, client)) {
      await client.query("ROLLBACK");
      return { error: "TRACKING_ALREADY_EXISTS" };
    }

    if (!(await activeCourierExists(courierId, client))) {
      await client.query("ROLLBACK");
      return { error: "COURIER_NOT_FOUND" };
    }

    if (!(await unitExists(unitId, client))) {
      await client.query("ROLLBACK");
      return { error: "UNIT_NOT_FOUND" };
    }

    const collectionPolicy = resetCollectionDeadline ? await readCollectionPolicy(client) : null;
    await client.query(
      `
        UPDATE parcels
        SET
          tracking_number = $1,
          courier_id = $2,
          unit_id = $3,
          delivery_person_contact = $4,
          parcel_photo_url = $5,
          parcel_room_id = $7,
          collection_deadline = CASE WHEN $8 THEN NOW() + $9::int * INTERVAL '1 day' ELSE collection_deadline END,
          overdue_reminder_days = CASE WHEN $8 THEN $10::jsonb ELSE overdue_reminder_days END,
          status = CASE WHEN $8 THEN 'PENDING_COLLECTION' ELSE status END,
          updated_at = NOW()
        WHERE parcel_id = $6
          AND deleted_at IS NULL
      `,
      [trackingNumber, courierId, unitId, deliveryPersonContact, parcelPhotoUrl, parcelId, roomId, resetCollectionDeadline,
        collectionPolicy?.collection_days || 7, collectionPolicy ? JSON.stringify(collectionPolicy.reminder_days) : null]
    );

    const updatedRow = await getParcelRowById(parcelId, {}, client);
    if (unitChanged && !updatedRow.resident_user_id) return await reject('UNIT_RESIDENT_REQUIRED');
    const changes = {};
    const addChange = (key, before, after) => {
      const beforeValue = before instanceof Date ? before.toISOString() : before ?? null;
      const afterValue = after instanceof Date ? after.toISOString() : after ?? null;
      if (String(beforeValue) !== String(afterValue)) changes[key] = { before: beforeValue, after: afterValue };
    };
    addChange("tracking_number", currentParcel.tracking_number, updatedRow.tracking_number);
    addChange("courier", currentParcel.courier_name, updatedRow.courier_name);
    addChange("unit", currentParcel.full_unit_code, updatedRow.full_unit_code);
    if (resetCollectionDeadline) {
      addChange('collection_deadline', currentParcel.collection_deadline, updatedRow.collection_deadline);
      addChange('status', currentParcel.is_overdue ? 'Overdue' : 'Pending Collection', 'Pending Collection');
    }
    if (currentParcel.delivery_person_contact !== updatedRow.delivery_person_contact) changes.delivery_contact_changed = true;
    if (currentParcel.parcel_photo_url !== updatedRow.parcel_photo_url) {
      changes.parcel_photo = {
        before: currentParcel.parcel_photo_url ? 'Photo uploaded' : 'No photo',
        after: currentParcel.parcel_photo_url ? 'Photo replaced' : 'Photo added'
      };
    }
    addChange("parcel_room", currentParcel.parcel_room_name, updatedRow.parcel_room_name);
    const parcelAudit = { client, actor: requester, entityType: 'PARCEL', entityId: parcelId, entityReference: updatedRow.tracking_number };
    const parcelContext = { tracking_number: updatedRow.tracking_number, unit: updatedRow.full_unit_code };
    if (changes.tracking_number) await recordAuditLog({ ...parcelAudit, action: AUDIT_ACTIONS.PARCEL_TRACKING_CHANGED,
      description: 'Parcel tracking number changed.', metadata: { ...parcelContext, changes: { tracking_number: changes.tracking_number } } });
    if (unitChanged) await recordAuditLog({ ...parcelAudit, action: AUDIT_ACTIONS.PARCEL_UNIT_REASSIGNED,
      description: 'Parcel unit reassigned.', metadata: { ...parcelContext, reason: unitChangeReason,
        changes: { unit: changes.unit, collection_deadline: changes.collection_deadline } } });
    const detailChanges = Object.fromEntries(['courier', 'delivery_contact_changed', 'parcel_photo']
      .filter(field => Object.hasOwn(changes, field)).map(field => [field, changes[field]]));
    if (Object.keys(detailChanges).length) await recordAuditLog({ ...parcelAudit, action: AUDIT_ACTIONS.PARCEL_DETAILS_EDITED,
      description: 'Parcel details edited.', metadata: { ...parcelContext, changes: detailChanges } });
    if (currentParcel.parcel_room_id !== updatedRow.parcel_room_id) {
      await recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.PARCEL_ROOM_ASSIGNMENT_CHANGED,
        entityType: "PARCEL", entityId: parcelId, entityReference: updatedRow.tracking_number,
        description: `Parcel ${updatedRow.tracking_number} room changed from ${currentParcel.parcel_room_name || "Unassigned"} to ${updatedRow.parcel_room_name}.`,
        metadata: {
          tracking_number: updatedRow.tracking_number,
          unit: updatedRow.full_unit_code,
          previous_parcel_room_id: currentParcel.parcel_room_id,
          previous_parcel_room_name: currentParcel.parcel_room_name,
          parcel_room_id: updatedRow.parcel_room_id,
          parcel_room_name: updatedRow.parcel_room_name,
          reason: roomChangeReason
        } });
    }
    const editAudit = Object.keys(changes).length || roomChanged || unitChanged ? await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.PARCEL_EDITED,
      entityType: "PARCEL",
      entityId: parcelId,
      entityReference: updatedRow.tracking_number,
      description: `Parcel ${updatedRow.tracking_number} was edited.`,
      metadata: {
        tracking_number: updatedRow.tracking_number,
        courier: updatedRow.courier_name,
        unit: updatedRow.full_unit_code,
        changes,
        main_trail: false,
        ...(roomChanged ? { room_change_reason: roomChangeReason } : {}),
        ...(currentParcel.parcel_photo_url !== updatedRow.parcel_photo_url ? {
          registration_photo: { before: currentParcel.parcel_photo_url, after: updatedRow.parcel_photo_url }
        } : {}),
        ...(unitChanged ? { reason: unitChangeReason, previous_resident_user_id: currentParcel.resident_user_id,
          resident_user_id: updatedRow.resident_user_id } : {})
      }
    }) : null;
    const notifications = unitChanged ? await persistParcelUnitChangeNotifications({ client, previous: currentParcel,
      parcel: updatedRow, auditId: editAudit.auditLog.audit_log_id }) : [];
    if (roomChanged && !unitChanged) {
      const notification = await persistParcelRoomChangeNotification({ client, previous: currentParcel,
        parcel: updatedRow, auditId: editAudit.auditLog.audit_log_id });
      if (notification) notifications.push(notification);
    }
    const { row: finalRow, notice } = correctCollection
      ? await reverseCollectionWithNotice(client, requester, currentParcel, correction.reason)
      : { row: updatedRow };
    if (notice) notifications.push(notice);
    await client.query("COMMIT");

    deliverNotificationsInBackground(notifications, 'parcel update');

    return {
      parcel: toSafeParcel(finalRow)
    };
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      return { error: "TRACKING_ALREADY_EXISTS" };
    }

    throw error;
  } finally {
    client.release();
  }
}

async function reverseCollectionWithNotice(client, requester, current, reason) {
  const { auditLog } = await correctParcelCollection(client, requester, current, reason);
  const row = await getParcelRowById(current.parcel_id, {}, client);
  const notice = await persistParcelLifecycleNotice({ client, parcel: row, type: 'COLLECTION_REVERSED', auditId: auditLog.audit_log_id });
  return { row, notice };
}

export async function updateParcelStatus({ requester, parcelId, status, reason }) {
  if (!canManageParcels(requester.role)) {
    return { error: "FORBIDDEN" };
  }

  const normalizedStatus = normalizeParcelStatus(status);

  if (!STORED_STATUSES.includes(normalizedStatus)) {
    return { error: "INVALID_STORED_STATUS" };
  }

  if (normalizedStatus === "COLLECTED") {
    return { error: "COLLECTION_STATUS_RESTRICTED" };
  }

  const client = await pool.connect();
  let row, notice;
  try {
    await client.query('BEGIN');
    const current = await getParcelRowById(parcelId, { lock: true }, client);
    const validation = current ? validateCollectionCorrection(current, normalizedStatus, reason) : { error: 'PARCEL_NOT_FOUND' };
    if (validation.error) { await client.query('ROLLBACK'); return validation; }
    ({ row, notice } = await reverseCollectionWithNotice(client, requester, current, validation.reason));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  deliverNotificationsInBackground(notice, 'parcel update');
  return { parcel: toSafeParcel(row) };
}

export async function softDeleteParcel({ requester, parcelId }) {
  if (!canDeleteParcels(requester.role)) {
    return { error: "FORBIDDEN_DELETE" };
  }

  const client = await pool.connect();
  let deletedRow, notice;
  try {
    await client.query('BEGIN');
    const currentParcel = await getParcelRowById(parcelId, { lock: true }, client);

    if (!currentParcel) {
      await client.query('ROLLBACK');
      return { error: "PARCEL_NOT_FOUND" };
    }

    await client.query(
      `
        UPDATE parcels
        SET
          deleted_at = NOW(),
          deleted_by = $1,
          updated_at = NOW()
        WHERE parcel_id = $2
          AND deleted_at IS NULL
      `,
      [requester.user_id, parcelId]
    );

    const { auditLog } = await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.PARCEL_DELETED,
      entityType: "PARCEL",
      entityId: parcelId,
      entityReference: currentParcel.tracking_number,
      description: `Parcel ${currentParcel.tracking_number} was deleted.`,
      metadata: {
        tracking_number: currentParcel.tracking_number,
        courier: currentParcel.courier_name,
        unit: currentParcel.full_unit_code,
        parcel_room_name: currentParcel.parcel_room_name,
        status: currentParcel.display_status
      }
    });

    if (currentParcel.status === 'PENDING_COLLECTION') {
      notice = await persistParcelLifecycleNotice({ client, parcel: currentParcel, type: 'PARCEL_REMOVED', auditId: auditLog.audit_log_id });
    }
    deletedRow = await getParcelRowById(parcelId, {
      includeDeleted: true
    }, client);
    await client.query('COMMIT');

  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
  deliverNotificationsInBackground(notice, 'parcel removed');
  return { message: "Parcel record deleted successfully.", parcel: toSafeParcel(deletedRow, { includeDeleted: true }) };
}

export async function exportParcels({ requester, filters = {} }) {
  if (!canExportParcels(requester.role)) {
    return { error: "FORBIDDEN_EXPORT" };
  }

  const filterResult = buildParcelFilters({
    filters,
    requesterRole: requester.role,
    forExport: true
  });

  if (filterResult.error) {
    return filterResult;
  }

  const sorting = parcelSorting({ ...filters, status: filterResult.appliedFilters.status });
  if (sorting.error) return sorting;

  const result = await pool.query(
    `
      SELECT ${PARCEL_DETAIL_COLUMNS}, collection.collected_by_name, collection.verified_by_name
      FROM parcels p
      ${PARCEL_JOINS}
      LEFT JOIN LATERAL (
        SELECT COALESCE(NULLIF(TRIM(CONCAT_WS(' ', resident.first_name, resident.last_name)), ''),
            session.unit_reference, 'Resident') AS collected_by_name,
          COALESCE(NULLIF(TRIM(CONCAT_WS(' ', verifier.first_name, verifier.last_name)), ''),
            CASE WHEN verifier.user_id IS NOT NULL THEN 'Guard' END) AS verified_by_name
        FROM parcel_collection_items item
        JOIN parcel_collections pickup ON pickup.collection_id = item.collection_id
        LEFT JOIN collection_verification_sessions session ON session.collection_id = pickup.collection_id AND session.status = 'COMPLETED'
        LEFT JOIN users resident ON resident.user_id = pickup.resident_id
        LEFT JOIN users verifier ON verifier.user_id = COALESCE(session.guard_id, pickup.verified_by)
        WHERE item.parcel_id = p.parcel_id AND p.status = 'COLLECTED' AND p.collected_at IS NOT NULL
          AND pickup.collection_status = 'USED'
          AND NOT EXISTS (
            SELECT 1 FROM audit_logs a
            WHERE a.entity_type = 'PARCEL' AND a.entity_id = p.parcel_id AND a.action = 'Parcel Collection Corrected'
              AND a.metadata->'previous_collection'->>'collection_id' = pickup.collection_id::text
          )
        ORDER BY COALESCE(session.completed_at, pickup.collected_at) DESC NULLS LAST, pickup.collection_id DESC
        LIMIT 1
      ) collection ON TRUE
      ${filterResult.whereSql}
      ORDER BY ${sorting.sql}
    `,
    filterResult.params
  );

  const data = result.rows.map((row) => {
    const registeredBy = toSafeUser(row, "registered");
    const registeredByName = [registeredBy?.first_name, registeredBy?.last_name].filter(Boolean).join(" ");

    return {
      tracking_number: row.tracking_number,
      status: row.status === "PENDING" ? "PENDING_COLLECTION" : row.status,
      display_status: row.display_status,
      is_overdue: Boolean(row.is_overdue),
      unit_full_code: row.full_unit_code,
      courier_name: row.courier_name,
      registered_by_name: registeredByName || registeredBy?.role || null,
      parcel_room_name: row.parcel_room_name || "Not Assigned",
      collection_deadline: row.collection_deadline,
      collected_at: row.collected_at,
      collected_by_name: row.collected_by_name ?? null,
      verified_by_name: row.verified_by_name ?? null,
      created_at: row.created_at
    };
  });

  return {
    data,
    count: data.length,
    filters: filterResult.appliedFilters
  };
}

export function getParcelStatusOptions() {
  return {
    statuses: [
      {
        value: "PENDING_COLLECTION",
        label: "Pending Collection",
        stored: true
      },
      {
        value: "OVERDUE",
        label: "Overdue",
        stored: false,
        note: "Calculated when a pending parcel is past its collection deadline."
      },
      {
        value: "COLLECTED",
        label: "Collected",
        stored: true
      }
    ]
  };
}
