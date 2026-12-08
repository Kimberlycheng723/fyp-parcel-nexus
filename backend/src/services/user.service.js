import { pool } from "../db/pool.js";
import { createActivationTokenForUser } from "./activation.service.js";
import { buildActivationLink, sendActivationEmail, sendAccountStatusEmail } from "./email.service.js";
import { findOrCreateUnitByCode, getUnitCodeFromInput } from "./unit.service.js";
import {
  isValidEmail,
  isValidUserRole,
  isValidUserStatus,
  normalizeEmail,
  normalizeOptionalString,
  normalizeRequiredString
} from "../utils/userValidation.js";
import { AUDIT_ACTIONS, recordAuditLog, recordAuditLogSafely } from "./audit.service.js";
import { revokeAllSessions } from "./authSession.service.js";

const USER_DETAIL_COLUMNS = `
  u.user_id,
  u.email,
  u.first_name,
  u.last_name,
  u.phone_number,
  u.role,
  u.unit_id,
  u.created_by,
  u.status,
  u.created_at,
  u.updated_at,
  u.profile_photo_updated_at,
  units.block,
  units.floor,
  units.unit_number,
  units.full_unit_code,
  creator.user_id AS creator_user_id,
  creator.first_name AS creator_first_name,
  creator.last_name AS creator_last_name,
  creator.email AS creator_email,
  creator.role AS creator_role
`;

// Compare each numeric run by its significant length, then digits (2 before 10).
const UNIT_NATURAL_SORT = `CASE WHEN units.full_unit_code IS NOT NULL THEN ARRAY(
  SELECT CASE WHEN part[1] ~ '^[0-9]+$'
    THEN LPAD(LENGTH(LTRIM(part[1], '0'))::text, 10, '0') || LTRIM(part[1], '0')
    ELSE LOWER(part[1]) END
  FROM REGEXP_MATCHES(units.full_unit_code, '[0-9]+|[^0-9]+', 'g') WITH ORDINALITY AS parts(part, position)
  ORDER BY position
) END`;

function allowedRolesForRequester(requesterRole) {
  if (requesterRole === "SUPER_ADMIN") {
    return ["ADMIN"];
  }

  if (requesterRole === "ADMIN") {
    return ["GUARD", "RESIDENT"];
  }

  return [];
}

function canManageRole(requesterRole, targetRole) {
  return allowedRolesForRequester(requesterRole).includes(targetRole);
}

function toSafeUser(row) {
  return {
    user_id: row.user_id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    phone_number: row.phone_number,
    role: row.role,
    unit_id: row.unit_id,
    created_by: row.created_by,
    created_by_user: row.created_by
      ? {
          user_id: row.creator_user_id,
          first_name: row.creator_first_name,
          last_name: row.creator_last_name,
          email: row.creator_email,
          role: row.creator_role
        }
      : null,
    unit: row.unit_id
      ? {
          unit_id: row.unit_id,
          block: row.block,
          floor: row.floor,
          unit_number: row.unit_number,
          full_unit_code: row.full_unit_code
        }
      : null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    profile_photo_updated_at: row.profile_photo_updated_at
  };
}

function getDevelopmentActivationData(rawToken) {
  if (process.env.NODE_ENV !== "development") {
    return {};
  }

  return {
    developmentActivationToken: rawToken,
    developmentActivationLink: buildActivationLink(rawToken)
  };
}

async function getUserRowById(userId, client = pool) {
  const result = await client.query(
    `
      SELECT ${USER_DETAIL_COLUMNS}
      FROM users u
      LEFT JOIN units ON units.unit_id = u.unit_id
      LEFT JOIN users creator ON creator.user_id = u.created_by
      WHERE u.user_id = $1
      LIMIT 1
    `,
    [userId]
  );

  return result.rows[0] || null;
}

async function emailExists(email, excludedUserId = null, client = pool) {
  const result = await client.query(
    `
      SELECT user_id
      FROM users
      WHERE LOWER(email) = $1
        AND ($2::uuid IS NULL OR user_id <> $2::uuid)
      LIMIT 1
    `,
    [email, excludedUserId]
  );

  return Boolean(result.rows[0]);
}

async function unitHasResidentAccount(unitId, excludedUserId = null, client = pool) {
  const result = await client.query(
    `
      SELECT user_id
      FROM users
      WHERE unit_id = $1
        AND role = 'RESIDENT'
        AND status IN ('PENDING_ACTIVATION', 'ACTIVE')
        AND ($2::uuid IS NULL OR user_id <> $2::uuid)
      LIMIT 1
    `,
    [unitId, excludedUserId]
  );

  return Boolean(result.rows[0]);
}

function validateCreateInput({ requesterRole, input }) {
  const role = normalizeRequiredString(input.role).toUpperCase();
  const email = normalizeEmail(input.email);
  const phoneNumber = normalizeRequiredString(input.phone_number);
  const firstName = normalizeOptionalString(input.first_name);
  const lastName = normalizeOptionalString(input.last_name);
  const fullUnitCode = getUnitCodeFromInput(input);

  if (!role) {
    return { error: "ROLE_REQUIRED" };
  }

  if (!isValidUserRole(role) || role === "SUPER_ADMIN") {
    return { error: "INVALID_ROLE" };
  }

  if (!canManageRole(requesterRole, role)) {
    return { error: "FORBIDDEN_ROLE" };
  }

  if (!email) {
    return { error: "EMAIL_REQUIRED" };
  }

  if (!isValidEmail(email)) {
    return { error: "INVALID_EMAIL" };
  }

  if (!phoneNumber) {
    return { error: "PHONE_REQUIRED" };
  }

  if ((role === "ADMIN" || role === "GUARD") && (!firstName || !lastName)) {
    return { error: "NAME_REQUIRED" };
  }

  if (role === "RESIDENT" && !fullUnitCode) {
    return { error: "UNIT_REQUIRED" };
  }

  return {
    value: {
      role,
      email,
      phoneNumber,
      firstName,
      lastName,
      fullUnitCode
    }
  };
}

export function getAllowedManagedRoles(requesterRole) {
  return allowedRolesForRequester(requesterRole);
}

export async function createManagedUser({ requester, input }) {
  if (!requester?.user_id) {
    return { error: "FORBIDDEN" };
  }

  const validation = validateCreateInput({
    requesterRole: requester.role,
    input
  });

  if (validation.error) {
    return validation;
  }

  const data = validation.value;
  const client = await pool.connect();
  let createdUserId;

  try {
    await client.query("BEGIN");

    if (await emailExists(data.email, null, client)) {
      await client.query("ROLLBACK");
      return { error: "EMAIL_ALREADY_EXISTS" };
    }

    let unitId = null;

    if (data.role === "RESIDENT") {
      const unit = await findOrCreateUnitByCode(data.fullUnitCode, client);
      unitId = unit.unit_id;

      if (await unitHasResidentAccount(unitId, null, client)) {
        await client.query("ROLLBACK");
        return { error: "UNIT_ALREADY_HAS_RESIDENT" };
      }
    }

    const insertResult = await client.query(
      `
        INSERT INTO users (
          email,
          password_hash,
          first_name,
          last_name,
          phone_number,
          role,
          unit_id,
          created_by,
          status
        )
        VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, 'PENDING_ACTIVATION')
        RETURNING user_id
      `,
      [
        data.email,
        data.role === "RESIDENT" ? null : data.firstName,
        data.role === "RESIDENT" ? null : data.lastName,
        data.phoneNumber,
        data.role,
        unitId,
        requester.user_id
      ]
    );

    await recordAuditLog({
      client,
      actor: requester,
      action: data.role === 'ADMIN' ? AUDIT_ACTIONS.ADMIN_ACCOUNT_CREATED : AUDIT_ACTIONS.USER_ACCOUNT_CREATED,
      entityType: "USER_ACCOUNT",
      entityId: insertResult.rows[0].user_id,
      entityReference: data.email,
      description: `${data.role} account ${data.email} was created.`,
      metadata: {
        first_name: data.firstName,
        last_name: data.lastName,
        account_role: data.role,
        account_status: "PENDING_ACTIVATION",
        unit: data.role === "RESIDENT" ? data.fullUnitCode : null
      }
    });

    await client.query("COMMIT");
    createdUserId = insertResult.rows[0].user_id;
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      if (error.constraint === "users_one_resident_per_unit_idx") return { error: "UNIT_ALREADY_HAS_RESIDENT" };
      return { error: "UNIQUE_CONSTRAINT_FAILED" };
    }

    throw error;
  } finally {
    client.release();
  }

  const activationToken = await createActivationTokenForUser(createdUserId);
  const activationLink = buildActivationLink(activationToken.rawToken);
  let emailResult;

  try {
    emailResult = await sendActivationEmail({
      to: data.email,
      activationLink
    });
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.warn("Activation email could not be sent. Check SMTP configuration.");
    }

    emailResult = {
      sent: false,
      skipped: false,
      failed: true
    };
  }

  return {
    user: toSafeUser(await getUserRowById(createdUserId)),
    activationEmail: {
      sent: emailResult.sent,
      skipped: emailResult.skipped || false,
      failed: emailResult.failed || false
    },
    ...getDevelopmentActivationData(activationToken.rawToken)
  };
}

export async function listManagedUsers({ requester, filters = {} }) {
  const allowedRoles = allowedRolesForRequester(requester.role);

  if (allowedRoles.length === 0) {
    return { error: "FORBIDDEN" };
  }

  const requestedRole = normalizeRequiredString(filters.role).toUpperCase();
  const requestedStatus = normalizeRequiredString(filters.status).toUpperCase();
  const search = normalizeRequiredString(filters.search);
  const page = Math.max(Number(filters.page || 1), 1);
  const limit = Math.min(Math.max(Number(filters.limit || 20), 1), 100);
  const offset = (page - 1) * limit;

  if (requestedRole && !allowedRoles.includes(requestedRole)) {
    return { error: "FORBIDDEN_ROLE" };
  }

  if (requestedStatus && !isValidUserStatus(requestedStatus)) {
    return { error: "INVALID_STATUS" };
  }

  const sortBy = normalizeRequiredString(filters.sort_by) || (requestedRole === "RESIDENT" ? "unit" : "name");
  const sortDirection = (normalizeRequiredString(filters.sort_direction) || "asc").toUpperCase();
  const sortableColumns = {
    name: "NULLIF(LOWER(TRIM(CONCAT_WS(' ', u.first_name, u.last_name))), '')",
    created_at: "u.created_at",
    ...(requestedRole === "RESIDENT" ? { unit: UNIT_NATURAL_SORT } : {})
  };
  if (!Object.hasOwn(sortableColumns, sortBy) || (requestedRole === "RESIDENT" && sortBy === "name") || !["ASC", "DESC"].includes(sortDirection)) {
    return { error: "INVALID_SORT" };
  }

  const whereClauses = ["u.role = ANY($1::text[])"];
  const params = [requestedRole ? [requestedRole] : allowedRoles];

  if (requestedStatus) {
    params.push(requestedStatus);
    whereClauses.push(`u.status = $${params.length}`);
  }

  if (search) {
    params.push(`%${search.toLowerCase()}%`);
    whereClauses.push(`
      (
        LOWER(u.email) LIKE $${params.length}
        OR LOWER(COALESCE(u.first_name, '')) LIKE $${params.length}
        OR LOWER(COALESCE(u.last_name, '')) LIKE $${params.length}
        OR LOWER(COALESCE(u.phone_number, '')) LIKE $${params.length}
        OR LOWER(COALESCE(units.full_unit_code, '')) LIKE $${params.length}
      )
    `);
  }

  params.push(limit);
  const limitIndex = params.length;
  params.push(offset);
  const offsetIndex = params.length;

  const result = await pool.query(
    `
      SELECT ${USER_DETAIL_COLUMNS}, COUNT(*) OVER() AS total_count
      FROM users u
      LEFT JOIN units ON units.unit_id = u.unit_id
      LEFT JOIN users creator ON creator.user_id = u.created_by
      WHERE ${whereClauses.join(" AND ")}
      ORDER BY ${sortableColumns[sortBy]} ${sortDirection} NULLS LAST, u.user_id ASC
      LIMIT $${limitIndex}
      OFFSET $${offsetIndex}
    `,
    params
  );

  const total = Number(result.rows[0]?.total_count || 0);

  return {
    users: result.rows.map(toSafeUser),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

export async function getManagedUserById({ requester, userId }) {
  const user = await getUserRowById(userId);

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  if (!canManageRole(requester.role, user.role)) {
    return { error: "FORBIDDEN" };
  }

  return {
    user: toSafeUser(user)
  };
}

export async function getManagedUserPhoto({ requester, userId }) {
  if (!allowedRolesForRequester(requester.role).length) return { error: 'FORBIDDEN' };
  const { rows } = await pool.query('SELECT role, profile_photo, profile_photo_type FROM users WHERE user_id = $1', [userId]);
  const account = rows[0];
  if (!account) return { error: 'USER_NOT_FOUND' };
  if (!canManageRole(requester.role, account.role)) return { error: 'FORBIDDEN' };
  if (!account.profile_photo) return { error: 'PROFILE_PHOTO_NOT_FOUND' };
  return { photo: { buffer: account.profile_photo, type: account.profile_photo_type } };
}

export async function updateManagedUser({ requester, userId, updates }) {
  const currentUser = await getUserRowById(userId);

  if (!currentUser) {
    return { error: "USER_NOT_FOUND" };
  }

  if (!canManageRole(requester.role, currentUser.role)) {
    return { error: "FORBIDDEN" };
  }

  const email = normalizeEmail(updates.email ?? currentUser.email);
  const phoneNumber = normalizeRequiredString(updates.phone_number ?? currentUser.phone_number);
  const firstName = normalizeOptionalString(updates.first_name ?? currentUser.first_name);
  const lastName = normalizeOptionalString(updates.last_name ?? currentUser.last_name);
  const fullUnitCode = getUnitCodeFromInput(updates);

  if (!email) {
    return { error: "EMAIL_REQUIRED" };
  }

  if (!isValidEmail(email)) {
    return { error: "INVALID_EMAIL" };
  }

  if (!phoneNumber) {
    return { error: "PHONE_REQUIRED" };
  }

  if ((currentUser.role === "ADMIN" || currentUser.role === "GUARD") && (!firstName || !lastName)) {
    return { error: "NAME_REQUIRED" };
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    if (await emailExists(email, userId, client)) {
      await client.query("ROLLBACK");
      return { error: "EMAIL_ALREADY_EXISTS" };
    }

    let unitId = currentUser.unit_id;

    if (currentUser.role === "RESIDENT" && fullUnitCode) {
      const unit = await findOrCreateUnitByCode(fullUnitCode, client);
      unitId = unit.unit_id;

      if (currentUser.status !== "DEACTIVATED" && await unitHasResidentAccount(unitId, userId, client)) {
        await client.query("ROLLBACK");
        return { error: "UNIT_ALREADY_HAS_RESIDENT" };
      }
    }

    await client.query(
      `
        UPDATE users
        SET
          email = $1,
          phone_number = $2,
          first_name = $3,
          last_name = $4,
          unit_id = $5
        WHERE user_id = $6
      `,
      [
        email,
        phoneNumber,
        currentUser.role === "RESIDENT" ? null : firstName,
        currentUser.role === "RESIDENT" ? null : lastName,
        currentUser.role === "RESIDENT" ? unitId : null,
        userId
      ]
    );

    const updatedUser = await getUserRowById(userId, client);
    const changes = {};
    const addChange = (field, before, after) => {
      if (String(before ?? "") !== String(after ?? "")) changes[field] = { before: before ?? null, after: after ?? null };
    };
    addChange("email", currentUser.email, updatedUser.email);
    addChange("phone_number", currentUser.phone_number, updatedUser.phone_number);
    addChange("first_name", currentUser.first_name, updatedUser.first_name);
    addChange("last_name", currentUser.last_name, updatedUser.last_name);
    addChange("unit", currentUser.full_unit_code, updatedUser.full_unit_code);
    if (Object.keys(changes).length) await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.USER_DETAILS_EDITED,
      entityType: "USER_ACCOUNT",
      entityId: userId,
      entityReference: updatedUser.email,
      description: `${updatedUser.role} account ${updatedUser.email} was updated.`,
      metadata: { account_name: [updatedUser.first_name, updatedUser.last_name].filter(Boolean).join(' '),
        account_role: updatedUser.role, unit: updatedUser.full_unit_code, changes }
    });

    await client.query("COMMIT");

    return {
      user: toSafeUser(await getUserRowById(userId))
    };
  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      if (error.constraint === "users_one_resident_per_unit_idx") return { error: "UNIT_ALREADY_HAS_RESIDENT" };
      return { error: "UNIQUE_CONSTRAINT_FAILED" };
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function updateManagedUserStatus({ requester, userId, status }) {
  const normalizedStatus = normalizeRequiredString(status).toUpperCase();

  if (!["ACTIVE", "DEACTIVATED"].includes(normalizedStatus)) {
    return { error: "INVALID_STATUS" };
  }

  if (requester.user_id === userId) {
    return { error: "CANNOT_UPDATE_SELF_STATUS" };
  }

  const currentUser = await getUserRowById(userId);

  if (!currentUser) {
    return { error: "USER_NOT_FOUND" };
  }

  if (!canManageRole(requester.role, currentUser.role)) {
    return { error: "FORBIDDEN" };
  }

  if (normalizedStatus === "ACTIVE") {
    const passwordResult = await pool.query(
      `
        SELECT password_hash
        FROM users
        WHERE user_id = $1
        LIMIT 1
      `,
      [userId]
    );

    if (!passwordResult.rows[0]?.password_hash) {
      return { error: "CANNOT_ACTIVATE_WITHOUT_PASSWORD" };
    }
  }

  let statusChange;
  try {
    statusChange = await pool.query(
      `
        UPDATE users
        SET status = $1
        WHERE user_id = $2 AND status IS DISTINCT FROM $1
        RETURNING user_id, email
      `,
      [normalizedStatus, userId]
    );
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'users_one_resident_per_unit_idx') return { error: 'UNIT_ALREADY_HAS_RESIDENT' };
    throw error;
  }
  if (statusChange.rowCount === 0) {
    return {
      user: toSafeUser(await getUserRowById(userId)),
      statusEmail: { sent: false, skipped: true, reason: "STATUS_UNCHANGED" }
    };
  }
  if (normalizedStatus === 'DEACTIVATED') await revokeAllSessions(userId);

  const updatedUser = await getUserRowById(userId);
  await recordAuditLogSafely({
    actor: requester,
    action: normalizedStatus === "ACTIVE" ? AUDIT_ACTIONS.ACCOUNT_REACTIVATED : AUDIT_ACTIONS.ACCOUNT_DEACTIVATED,
    entityType: "USER_ACCOUNT",
    entityId: userId,
    entityReference: updatedUser.email,
    description: `${updatedUser.role} account ${updatedUser.email} was ${normalizedStatus === "ACTIVE" ? "reactivated" : "deactivated"}.`,
    metadata: {
      account_name: [updatedUser.first_name, updatedUser.last_name].filter(Boolean).join(' '),
      account_role: updatedUser.role,
      unit: updatedUser.full_unit_code,
      changes: { status: { before: currentUser.status, after: normalizedStatus } }
    }
  });

  // Account-access notices also reach deactivated users, independently of notification preferences.
  let statusEmail;
  try {
    const result = await sendAccountStatusEmail({ to: statusChange.rows[0].email, status: normalizedStatus });
    statusEmail = { sent: result.sent, skipped: result.skipped || false, failed: result.failed || false };
    if (result.reason) statusEmail.reason = result.reason;
  } catch {
    statusEmail = { sent: false, skipped: false, failed: true };
  }
  if (!statusEmail.sent) console.warn("Account status email was not sent.", { userId, reason: statusEmail.reason || "DELIVERY_FAILED" });

  return {
    user: toSafeUser(updatedUser),
    statusEmail
  };
}

export async function resendManagedActivationEmail({ requester, userId }) {
  const user = await getUserRowById(userId);

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  if (!canManageRole(requester.role, user.role)) {
    return { error: "FORBIDDEN" };
  }

  if (user.status !== "PENDING_ACTIVATION") {
    return { error: "USER_NOT_PENDING_ACTIVATION" };
  }

  const activationToken = await createActivationTokenForUser(userId);
  const activationLink = buildActivationLink(activationToken.rawToken);
  let emailResult;

  try {
    emailResult = await sendActivationEmail({
      to: user.email,
      activationLink
    });
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.warn("Activation email could not be resent. Check SMTP configuration.");
    }

    emailResult = {
      sent: false,
      skipped: false,
      failed: true
    };
  }

  await recordAuditLogSafely({ actor: requester, action: AUDIT_ACTIONS.ACTIVATION_EMAIL_RESENT,
    entityType: 'USER_ACCOUNT', entityId: userId, entityReference: user.email,
    description: 'Activation email resend requested.',
    metadata: { account_name: [user.first_name, user.last_name].filter(Boolean).join(' '),
      account_role: user.role, unit: user.full_unit_code, email: user.email,
      delivery_outcome: emailResult.sent ? 'Sent' : emailResult.skipped ? 'Not sent (skipped)' : 'Failed' } });

  return {
    message: emailResult.failed
      ? "Activation token was generated, but email could not be sent. Please check SMTP settings."
      : "Activation email resent successfully.",
    activationEmail: {
      sent: emailResult.sent,
      skipped: emailResult.skipped || false,
      failed: emailResult.failed || false
    },
    ...getDevelopmentActivationData(activationToken.rawToken)
  };
}
