import { pool } from "../db/pool.js";
import { getActiveCourierById } from "./courier.service.js";
import { PARCEL_UPLOAD_DIR } from '../config/paths.js';
import { photoExists } from './photoStorage.service.js';
import { isDraftUuid } from '../utils/issueDrafts.js';
import {
  deliverPersistedNotification,
  persistParcelArrivalBatchNotifications
} from "./notification.service.js";
import { normalizeRequiredString } from "../utils/userValidation.js";
import { AUDIT_ACTIONS, recordAuditLog } from "./audit.service.js";
import { readCollectionPolicy } from './collectionPolicy.service.js';
import { validateRegistrationParcel, validateRegistrationSession } from '../utils/parcelRegistrationValidation.js';
import { getActiveParcelRoomForAssignment } from "./parcelRoom.service.js";
import { clearRegistrationDraft, lockRegistrationDraft } from './parcelRegistrationDraft.service.js';
import { parseDraftVersion } from '../utils/parcelRegistrationDrafts.js';

const PARCEL_DETAIL_COLUMNS = `
  p.parcel_id,
  p.parcel_room_id,
  room.name AS parcel_room_name,
  p.tracking_number,
  p.courier_id,
  p.unit_id,
  p.registered_by,
  p.delivery_person_contact,
  p.parcel_photo_url,
  p.status,
  p.collection_deadline,
  p.collected_at,
  p.created_at,
  p.updated_at,
  c.courier_name,
  c.courier_code,
  c.contact_number AS courier_contact_number,
  c.badge_color AS courier_badge_color,
  c.status AS courier_status,
  units.block,
  units.floor,
  units.unit_number,
  units.full_unit_code,
  registered_user.user_id AS registered_user_id,
  registered_user.first_name AS registered_user_first_name,
  registered_user.last_name AS registered_user_last_name,
  registered_user.email AS registered_user_email,
  registered_user.role AS registered_user_role
`;

function toSafeParcel(row) {
  return {
    parcel_id: row.parcel_id,
    parcel_room_id: row.parcel_room_id,
    parcel_room_name: row.parcel_room_name,
    tracking_number: row.tracking_number,
    courier_id: row.courier_id,
    courier: {
      courier_id: row.courier_id,
      courier_name: row.courier_name,
      courier_code: row.courier_code,
      contact_number: row.courier_contact_number,
      badge_color: row.courier_badge_color,
      status: row.courier_status
    },
    unit_id: row.unit_id,
    unit: {
      unit_id: row.unit_id,
      block: row.block,
      floor: row.floor,
      unit_number: row.unit_number,
      full_unit_code: row.full_unit_code
    },
    registered_by: row.registered_by,
    registered_by_user: {
      user_id: row.registered_user_id,
      first_name: row.registered_user_first_name,
      last_name: row.registered_user_last_name,
      email: row.registered_user_email,
      role: row.registered_user_role
    },
    delivery_person_contact: row.delivery_person_contact,
    parcel_photo_url: row.parcel_photo_url,
    parcel_status: row.status === "PENDING" ? "PENDING_COLLECTION" : row.status,
    collection_deadline: row.collection_deadline,
    registered_at: row.created_at,
    updated_at: row.updated_at
  };
}

async function findExistingTracking(client, courierId, trackingNumber) {
  const result = await client.query(
    'SELECT 1 FROM parcels WHERE LOWER(tracking_number) = LOWER($1) AND courier_id = $2 AND deleted_at IS NULL LIMIT 1',
    [trackingNumber, courierId]
  );
  return result.rowCount > 0;
}

export async function checkRegistrationParcel({ requester, input }) {
  if (requester?.role !== 'GUARD') return { error: 'FORBIDDEN' };
  const courierId = normalizeRequiredString(input?.courier_id);
  if (!isDraftUuid(courierId)) return { error: 'INVALID_COURIER_ID' };
  const validation = validateRegistrationParcel(input);
  if (validation.error) return validation;
  const { value } = validation;
  if (await findExistingTracking(pool, courierId, value.tracking_number)) {
    return { error: 'TRACKING_ALREADY_EXISTS', errors: value };
  }
  const unit = await pool.query(
    "SELECT 1 FROM users WHERE unit_id = $1 AND role = 'RESIDENT' AND status IN ('ACTIVE', 'PENDING_ACTIVATION')",
    [value.unit_id]
  );
  return unit.rowCount ? { available: true } : { error: 'UNIT_RESIDENT_UNAVAILABLE', errors: value };
}

async function getParcelRowsByIds(parcelIds, client = pool) {
  const result = await client.query(
    `
      SELECT ${PARCEL_DETAIL_COLUMNS}
      FROM parcels p
      INNER JOIN courier_companies c ON c.courier_id = p.courier_id
      INNER JOIN units ON units.unit_id = p.unit_id
      INNER JOIN users registered_user ON registered_user.user_id = p.registered_by
      LEFT JOIN parcel_rooms room ON room.id = p.parcel_room_id
      WHERE p.parcel_id = ANY($1::uuid[])
      ORDER BY p.created_at ASC
    `,
    [parcelIds]
  );

  return result.rows.map(toSafeParcel);
}

export async function registerParcelSession({ requester, input }) {
  if (requester?.role !== "GUARD" || !requester.user_id) {
    return { error: "FORBIDDEN" };
  }

  const validation = validateRegistrationSession(input);

  if (validation.error) {
    return validation;
  }

  const data = validation.value;
  const draftVersion = input.draft_version === undefined ? undefined : parseDraftVersion(input.draft_version);
  if (draftVersion === null) return { error: 'INVALID_DRAFT_VERSION' };
  const requestId = input.request_id;
  if (requestId !== undefined && (!isDraftUuid(requestId) || draftVersion === undefined)) {
    return { error: 'INVALID_REGISTRATION_REQUEST' };
  }
  const client = await pool.connect();
  let currentParcel;

  try {
    await client.query("BEGIN");
    if (draftVersion !== undefined) {
      const draft = await lockRegistrationDraft(client, requester.user_id);
      if (!draft) { await client.query('ROLLBACK'); return { error: 'FORBIDDEN' }; }
      const receipt = draft.completed_request;
      if (requestId && receipt?.id === requestId && receipt.version === draftVersion) {
        await client.query('COMMIT');
        return { message: 'Parcels registered successfully.', draft_version: draft.version, registered_count: receipt.count };
      }
      if (draft.version !== draftVersion) { await client.query('ROLLBACK'); return { error: 'REGISTRATION_DRAFT_CONFLICT' }; }
    }

    const courier = await getActiveCourierById(data.courierId, client);

    if (!courier) {
      await client.query("ROLLBACK");
      return { error: "COURIER_NOT_FOUND" };
    }

    const createdParcelIds = [];
    const collectionPolicy = await readCollectionPolicy(client);
    const pendingNotificationDeliveries = [];
    const arrivals = [];
    const rooms = new Map();
    // Consistent lock order avoids conflicts between concurrent multi-room batches.
    for (const roomId of [...new Set(data.parcels.map((parcel) => parcel.parcel_room_id))].sort()) {
      const result = await getActiveParcelRoomForAssignment(roomId, client);
      if (result.error) { await client.query("ROLLBACK"); return result; }
      rooms.set(roomId, result.parcel_room);
    }

    const unitIds = [...new Set(data.parcels.map(parcel => parcel.unit_id))];
    const { rows: unitRows } = await client.query(
      'SELECT unit_id, full_unit_code FROM units WHERE unit_id = ANY($1::uuid[]) ORDER BY unit_id FOR UPDATE', [unitIds]
    );
    const units = new Map(unitRows.map(unit => [unit.unit_id, unit]));

    for (const parcel of data.parcels) {
      currentParcel = parcel;
      const details = { unit_id: parcel.unit_id, tracking_number: parcel.tracking_number };
      const unit = units.get(parcel.unit_id);
      if (!unit) {
        await client.query("ROLLBACK");
        return { error: "UNIT_NOT_FOUND", errors: details };
      }

      if (parcel.parcel_photo_url && !await photoExists(PARCEL_UPLOAD_DIR, parcel.parcel_photo_url.split('/').pop(), client)) {
        await client.query('ROLLBACK');
        return { error: 'INVALID_PARCEL_PHOTO', errors: details };
      }
      if (await findExistingTracking(client, data.courierId, parcel.tracking_number)) {
        await client.query("ROLLBACK");
        return { error: "TRACKING_ALREADY_EXISTS", errors: details };
      }

      const insertResult = await client.query(
        `
          INSERT INTO parcels (
            tracking_number,
            courier_id,
            unit_id,
            registered_by,
            delivery_person_contact,
            parcel_photo_url,
            parcel_room_id,
            status,
            collection_deadline,
            overdue_reminder_days
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING_COLLECTION', NOW() + $8::int * INTERVAL '1 day', $9::jsonb)
          RETURNING parcel_id, collection_deadline, resident_user_id
        `,
        [
          parcel.tracking_number,
          data.courierId,
          parcel.unit_id,
          requester.user_id,
          data.deliveryPersonContact,
          parcel.parcel_photo_url,
          parcel.parcel_room_id,
          collectionPolicy.collection_days,
          JSON.stringify(collectionPolicy.reminder_days)
        ]
      );

      if (!insertResult.rows[0].resident_user_id) {
        await client.query('ROLLBACK');
        return { error: 'UNIT_RESIDENT_UNAVAILABLE', errors: details };
      }
      const parcelId = insertResult.rows[0].parcel_id;
      createdParcelIds.push(parcelId);

      arrivals.push({
        parcelId,
        trackingNumber: parcel.tracking_number,
        parcelRoomName: rooms.get(parcel.parcel_room_id).name,
        collectionDeadline: insertResult.rows[0].collection_deadline
      });

      await recordAuditLog({
        client,
        actor: requester,
        action: AUDIT_ACTIONS.PARCEL_REGISTERED,
        entityType: "PARCEL",
        entityId: parcelId,
        entityReference: parcel.tracking_number,
        description: `Parcel ${parcel.tracking_number} was registered for unit ${unit.full_unit_code}.`,
        metadata: {
          registration_photo: { photo: parcel.parcel_photo_url },
          tracking_number: parcel.tracking_number,
          courier: courier.courier_name,
          unit: unit.full_unit_code,
          parcel_room_id: parcel.parcel_room_id,
          parcel_room_name: rooms.get(parcel.parcel_room_id).name
        }
      });
    }

    // One arrival notice per resident for the whole batch.
    pendingNotificationDeliveries.push(...await persistParcelArrivalBatchNotifications({
      client, courierName: courier.courier_name, parcels: arrivals
    }));

    const parcels = await getParcelRowsByIds(createdParcelIds, client);
    const receipt = requestId ? { id: requestId, version: draftVersion, count: parcels.length } : null;
    const nextDraftVersion = draftVersion === undefined ? undefined : await clearRegistrationDraft(client, requester.user_id, receipt);

    await client.query("COMMIT");

    // In-app notices are committed; delivery must not hold the registration response or the connection.
    void Promise.all(
      pendingNotificationDeliveries.map((notification) =>
        deliverPersistedNotification(notification)
      )
    ).catch(error => console.error('Unable to deliver parcel arrival notifications.', error));

    return {
      message: "Parcels registered successfully.",
      ...(nextDraftVersion === undefined ? {} : { draft_version: nextDraftVersion }),
      summary: {
        courier_id: data.courierId,
        delivery_person_contact: data.deliveryPersonContact,
        count: parcels.length
      },
      parcels
    };
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505" && error.constraint === 'parcels_active_courier_tracking_lower_unique_idx' && currentParcel) {
      return { error: "TRACKING_ALREADY_EXISTS", errors: { unit_id: currentParcel.unit_id, tracking_number: currentParcel.tracking_number } };
    }

    throw error;
  } finally {
    client.release();
  }
}
