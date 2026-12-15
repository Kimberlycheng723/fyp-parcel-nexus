import { pool } from "../db/pool.js";
import { AUDIT_ACTIONS, recordAuditLog } from "./audit.service.js";
import { validateParcelRoomId, validateParcelRoomInput } from "../utils/parcelRoomValidation.js";

const ROOM_COLUMNS = "id, name, description, is_active, created_at, updated_at";
const ROOM_DEACTIVATION_LOCK = 19004;
const WAITING_COUNT = `SELECT COUNT(*)::integer FROM parcels
  WHERE parcel_room_id = $1 AND deleted_at IS NULL AND status IN ('PENDING', 'PENDING_COLLECTION')`;
const OTHER_ACTIVE_ROOM = "EXISTS (SELECT 1 FROM parcel_rooms WHERE is_active = TRUE AND id <> $1)";
const canRead = (requester) => ["ADMIN", "GUARD"].includes(requester?.role);
const canWrite = (requester) => requester?.role === "ADMIN" && Boolean(requester.user_id);

export async function listParcelRooms({ requester, activeOnly = false }) {
  if (!canRead(requester)) return { error: "FORBIDDEN" };
  const result = await pool.query(`SELECT ${ROOM_COLUMNS} FROM parcel_rooms
    ${activeOnly ? "WHERE is_active = TRUE" : ""} ORDER BY LOWER(name), id`);
  return { parcel_rooms: result.rows };
}

export async function getParcelRoom({ requester, roomId }) {
  if (!canRead(requester)) return { error: "FORBIDDEN" };
  const validation = validateParcelRoomId(roomId);
  if (validation.error) return validation;
  const result = await pool.query(`SELECT ${ROOM_COLUMNS} FROM parcel_rooms WHERE id = $1`, [validation.parcelRoomId]);
  return result.rows[0] ? { parcel_room: result.rows[0] } : { error: "PARCEL_ROOM_NOT_FOUND" };
}

export async function getParcelRoomDeactivationImpact({ requester, roomId }) {
  if (!canWrite(requester)) return { error: "FORBIDDEN" };
  const validation = validateParcelRoomId(roomId);
  if (validation.error) return validation;
  const { rows: [impact] } = await pool.query(`SELECT
    (${WAITING_COUNT}) AS parcels_still_waiting,
    (NOT is_active OR ${OTHER_ACTIVE_ROOM}) AS can_deactivate
    FROM parcel_rooms WHERE id = $1`, [validation.parcelRoomId]);
  return impact || { error: "PARCEL_ROOM_NOT_FOUND" };
}

// SHARE prevents deactivation between validation and a parcel transaction's commit.
export async function getActiveParcelRoomForAssignment(roomId, client) {
  const result = await client.query(`SELECT id, name, is_active FROM parcel_rooms WHERE id = $1 FOR SHARE`, [roomId]);
  const room = result.rows[0];
  if (!room) return { error: "PARCEL_ROOM_NOT_FOUND" };
  if (!room.is_active) return { error: "PARCEL_ROOM_INACTIVE" };
  return { parcel_room: room };
}

export async function createParcelRoom({ requester, input }) {
  if (!canWrite(requester)) return { error: "FORBIDDEN" };
  const validation = validateParcelRoomInput(input);
  if (validation.error) return validation;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(`INSERT INTO parcel_rooms (name, description, is_active) VALUES ($1, $2, $3)
      RETURNING ${ROOM_COLUMNS}`, [validation.value.name, validation.value.description ?? null, validation.value.is_active ?? true]);
    const room = result.rows[0];
    await recordAuditLog({ client, actor: requester, action: AUDIT_ACTIONS.PARCEL_ROOM_CREATED,
      entityType: "PARCEL_ROOM", entityId: room.id, entityReference: room.name,
      description: `Parcel room ${room.name} was created.`, metadata: { name: room.name, is_active: room.is_active } });
    await client.query("COMMIT");
    return { parcel_room: room };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505" && error.constraint === "parcel_rooms_name_unique_idx") return { error: "PARCEL_ROOM_ALREADY_EXISTS" };
    throw error;
  } finally { client.release(); }
}

export async function updateParcelRoom({ requester, roomId, input, statusOnly = false }) {
  if (!canWrite(requester)) return { error: "FORBIDDEN" };
  const id = validateParcelRoomId(roomId);
  if (id.error) return id;
  let validation;
  if (statusOnly) {
    if (!input || Array.isArray(input) || typeof input !== "object"
      || Object.keys(input).some((key) => key !== "is_active")) return { error: "INVALID_PARCEL_ROOM_INPUT" };
    if (typeof input.is_active !== "boolean") return { error: "INVALID_PARCEL_ROOM_STATUS" };
    validation = { value: { is_active: input.is_active } };
  } else {
    validation = validateParcelRoomInput(input, { partial: true });
    if (validation.error) return validation;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize deactivations across rooms before checking which rooms are still in use.
    if (validation.value.is_active === false) await client.query("SELECT pg_advisory_xact_lock($1)", [ROOM_DEACTIVATION_LOCK]);
    const current = (await client.query(`SELECT ${ROOM_COLUMNS} FROM parcel_rooms WHERE id = $1 FOR UPDATE`, [id.parcelRoomId])).rows[0];
    if (!current) { await client.query("ROLLBACK"); return { error: "PARCEL_ROOM_NOT_FOUND" }; }
    const next = { ...current, ...validation.value };
    const changes = {};
    for (const key of Object.keys(validation.value)) {
      if (current[key] !== next[key]) changes[key] = { before: current[key], after: next[key] };
    }
    if (Object.keys(changes).length === 0) { await client.query("COMMIT"); return { parcel_room: current }; }
    if (changes.is_active && !next.is_active) {
      const { rows: [{ has_other }] } = await client.query(`SELECT ${OTHER_ACTIVE_ROOM} AS has_other`, [current.id]);
      if (!has_other) { await client.query("ROLLBACK"); return { error: "PARCEL_ROOM_LAST_ACTIVE" }; }
    }
    const result = await client.query(`UPDATE parcel_rooms SET name = $1, description = $2, is_active = $3
      WHERE id = $4 RETURNING ${ROOM_COLUMNS}`, [next.name, next.description, next.is_active, current.id]);
    const room = result.rows[0];
    const auditContext = { client, actor: requester, entityType: "PARCEL_ROOM", entityId: room.id, entityReference: room.name };
    const { is_active: availabilityChange, ...roomChanges } = changes;
    if (Object.keys(roomChanges).length) await recordAuditLog({ ...auditContext, action: AUDIT_ACTIONS.PARCEL_ROOM_UPDATED,
      description: `Parcel room ${room.name} was updated.`, metadata: { name: room.name, changes: roomChanges } });
    if (availabilityChange) {
      const waiting = room.is_active ? undefined : (await client.query(`SELECT (${WAITING_COUNT}) AS count`, [room.id])).rows[0].count;
      await recordAuditLog({ ...auditContext,
        action: room.is_active ? AUDIT_ACTIONS.PARCEL_ROOM_ACTIVATED : AUDIT_ACTIONS.PARCEL_ROOM_DEACTIVATED,
        description: `Parcel room ${room.name} was set to ${room.is_active ? 'In Use' : 'Out of Use'}.`,
        metadata: { name: room.name, changes: { is_active: availabilityChange }, parcels_still_waiting: waiting } });
    }
    await client.query("COMMIT");
    return { parcel_room: room };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505" && error.constraint === "parcel_rooms_name_unique_idx") return { error: "PARCEL_ROOM_ALREADY_EXISTS" };
    throw error;
  } finally { client.release(); }
}
