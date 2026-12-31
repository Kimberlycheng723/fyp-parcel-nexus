import { pool } from "../db/pool.js";
import { createActivationTokenForUser, invalidateActivationTokens, rotateActivationToken } from "./activation.service.js";
import { buildActivationLink, sendActivationEmail, sendAccountStatusEmail } from "./email.service.js";
import { findOrCreateUnitByCode, getUnitCodeFromInput } from "./unit.service.js";
import {
  isValidEmail,
  isValidAccountPhone,
  isValidUserRole,
  isValidUserStatus,
  normalizeEmail,
  normalizeOptionalString,
  normalizeRequiredString
} from "../utils/userValidation.js";
import { AUDIT_ACTIONS, recordAuditLog, recordAuditLogSafely } from "./audit.service.js";
import { revokeAllSessions } from "./authSession.service.js";
import {
  PENDING_EMAIL_CHANGE_COLUMNS,
  PENDING_EMAIL_CHANGE_JOIN,
  cancelOpenEmailChange,
  getOpenEmailChange,
  openEmailChangeRequest,
  renewEmailChangeRequest,
  sendEmailChangeMessages,
  toPendingEmailChange
} from "./emailChange.service.js";

// Profile and session updates also touch updated_at, but do not change these fields.
const ACCOUNT_EDIT_REVISION = `md5(jsonb_build_array(
  u.role, u.status, u.email, u.first_name, u.last_name, u.phone_number, u.unit_id, units.full_unit_code
)::text)`;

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
  (u.password_hash IS NOT NULL) AS has_password,
  u.created_at,
  u.updated_at,
  ${ACCOUNT_EDIT_REVISION} AS edit_revision,
  CASE WHEN u.status = 'PENDING_ACTIVATION' THEN (
    SELECT t.expires_at FROM account_activation_tokens t
    WHERE t.user_id = u.user_id AND t.used_at IS NULL
    ORDER BY t.created_at DESC, t.token_id DESC LIMIT 1
  ) END AS activation_expires_at,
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
    has_password: row.has_password,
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
    pending_email_change: toPendingEmailChange(row),
    created_at: row.created_at,
    updated_at: row.updated_at,
    edit_revision: row.edit_revision,
    activation_expires_at: row.activation_expires_at,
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
      SELECT ${USER_DETAIL_COLUMNS}, ${PENDING_EMAIL_CHANGE_COLUMNS}
      FROM users u
      LEFT JOIN units ON units.unit_id = u.unit_id
      LEFT JOIN users creator ON creator.user_id = u.created_by
      ${PENDING_EMAIL_CHANGE_JOIN}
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
  if (!isValidAccountPhone(phoneNumber)) {
    return { error: "INVALID_PHONE" };
  }

  if ((role === "ADMIN" || role === "GUARD") && !firstName) {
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

function privateSetupTestInbox() {
  const inbox = normalizeEmail(process.env.PRIVATE_SETUP_TEST_INBOX);
  return /^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/.test(inbox) ? inbox : null;
}

function isPrivateSetupTestAlias(email, inbox) {
  if (!inbox) return false;
  const [local, domain] = email.split("@");
  const prefix = `${inbox.split("@")[0]}+`;
  return domain === "gmail.com" && local.startsWith(prefix) && local.length > prefix.length;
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
  const privateSetup = input.private_setup === true;
  if (privateSetup && !isPrivateSetupTestAlias(data.email, privateSetupTestInbox())) {
    return { error: "PRIVATE_SETUP_TEST_ALIAS_REQUIRED" };
  }
  const client = await pool.connect();
  let createdUserId;
  let privateToken;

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
        ...(privateSetup ? { activation_delivery: "private_test_link" } : {}),
        unit: data.role === "RESIDENT" ? data.fullUnitCode : null
      }
    });

    if (privateSetup) {
      privateToken = await rotateActivationToken(client, insertResult.rows[0].user_id);
    }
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

  if (privateToken) {
    return {
      user: toSafeUser(await getUserRowById(createdUserId)),
      privateSetupLink: buildActivationLink(privateToken.rawToken)
    };
  }

  const activationToken = await createActivationTokenForUser(createdUserId, data.email);
  let emailResult;

  try {
    emailResult = activationToken ? await sendActivationEmail({
      to: data.email,
      activationLink: buildActivationLink(activationToken.rawToken)
    }) : { sent: false, skipped: true };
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
    ...(activationToken && getDevelopmentActivationData(activationToken.rawToken))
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
  const positiveInteger = (value, fallback) => {
    const parsed = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  const limit = Math.min(positiveInteger(filters.limit, 20), 100);
  const page = Math.min(positiveInteger(filters.page, 1), Math.floor(Number.MAX_SAFE_INTEGER / limit));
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
      SELECT ${USER_DETAIL_COLUMNS}, ${PENDING_EMAIL_CHANGE_COLUMNS}, COUNT(*) OVER() AS total_count
      FROM users u
      LEFT JOIN units ON units.unit_id = u.unit_id
      LEFT JOIN users creator ON creator.user_id = u.created_by
      ${PENDING_EMAIL_CHANGE_JOIN}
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
    privateSetupAvailable: Boolean(privateSetupTestInbox()),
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
  if (currentUser.status === "DEACTIVATED") {
    return { error: "ACCOUNT_EDIT_DEACTIVATED" };
  }

  const email = normalizeEmail(updates.email ?? currentUser.email);
  const phoneNumber = normalizeRequiredString(updates.phone_number === undefined ? currentUser.phone_number : updates.phone_number);
  const firstName = normalizeOptionalString(updates.first_name ?? currentUser.first_name);
  const lastName = normalizeOptionalString(updates.last_name === undefined ? currentUser.last_name : updates.last_name);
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
  if (updates.phone_number !== undefined && !isValidAccountPhone(phoneNumber)) {
    return { error: "INVALID_PHONE" };
  }

  if ((currentUser.role === "ADMIN" || currentUser.role === "GUARD") && !firstName) {
    return { error: "NAME_REQUIRED" };
  }

  // Email changes: an active account keeps its current email until the new one is verified.
  // An account that is not activated yet has the email replaced and a new activation link sent.
  const emailChanged = email !== currentUser.email.toLowerCase();
  const replaceEmailNow = emailChanged && currentUser.status === "PENDING_ACTIVATION";
  const accountName = [currentUser.first_name, currentUser.last_name].filter(Boolean).join(" ");
  let emailChangeRequest;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const { rows: [lockedUser] } = await client.query(`
      SELECT u.status, u.email, u.unit_id, ${ACCOUNT_EDIT_REVISION} AS edit_revision, units.full_unit_code
      FROM users u LEFT JOIN units ON units.unit_id = u.unit_id
      WHERE u.user_id = $1 FOR UPDATE OF u
    `, [userId]);
    if (lockedUser?.status === "DEACTIVATED") {
      await client.query("ROLLBACK");
      return { error: "ACCOUNT_EDIT_DEACTIVATED" };
    }
    if (!lockedUser || lockedUser.status !== currentUser.status || lockedUser.email !== currentUser.email ||
        lockedUser.edit_revision !== currentUser.edit_revision ||
        (updates.expected_revision !== undefined && updates.expected_revision !== lockedUser.edit_revision)) {
      await client.query("ROLLBACK");
      return { error: lockedUser ? "ACCOUNT_CHANGED" : "USER_NOT_FOUND" };
    }

    if (emailChanged && await emailExists(email, userId, client)) {
      await client.query("ROLLBACK");
      return { error: "EMAIL_ALREADY_EXISTS" };
    }

    let unitId = lockedUser.unit_id;

    if (currentUser.role === "RESIDENT") {
      if (fullUnitCode && fullUnitCode !== lockedUser.full_unit_code?.toUpperCase()) {
        if (lockedUser.status !== "PENDING_ACTIVATION") {
          await client.query("ROLLBACK");
          return { error: "RESIDENT_UNIT_LOCKED" };
        }
        const unit = await findOrCreateUnitByCode(fullUnitCode, client);
        unitId = unit.unit_id;
        if (await unitHasResidentAccount(unitId, userId, client)) {
          await client.query("ROLLBACK");
          return { error: "UNIT_ALREADY_HAS_RESIDENT" };
        }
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
        replaceEmailNow ? email : currentUser.email,
        phoneNumber,
        currentUser.role === "RESIDENT" ? null : firstName,
        currentUser.role === "RESIDENT" ? null : lastName,
        currentUser.role === "RESIDENT" ? unitId : null,
        userId
      ]
    );

    if (replaceEmailNow) {
      // Earlier activation links went to the old address, so they stop working.
      await invalidateActivationTokens(client, userId);
      await cancelOpenEmailChange(userId, client);
    } else if (emailChanged) {
      const openRequest = await getOpenEmailChange(userId, client);
      // Saving the same pending address again keeps the existing link.
      if (openRequest?.new_email.toLowerCase() !== email) {
        emailChangeRequest = await openEmailChangeRequest({ client, user: currentUser, newEmail: email,
          source: "MANAGEMENT", requestedBy: requester.user_id });
        await recordAuditLog({
          client,
          actor: requester,
          action: AUDIT_ACTIONS.EMAIL_CHANGE_REQUESTED,
          entityType: "USER_ACCOUNT",
          entityId: userId,
          entityReference: currentUser.email,
          description: `Email change requested for ${currentUser.role} account ${currentUser.email}.`,
          metadata: { account_name: accountName, account_role: currentUser.role, unit: currentUser.full_unit_code,
            changes: { email: { before: currentUser.email, after: email } } }
        });
      }
    }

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

  const response = {};
  if (replaceEmailNow) {
    response.activationEmail = await sendNewActivationEmail({ requester, user: { ...currentUser, email } });
  } else if (emailChangeRequest) {
    const delivery = await sendEmailChangeMessages({ ...emailChangeRequest, notifyCurrentEmail: true });
    response.emailChange = { email, ...delivery };
  }
  return { user: toSafeUser(await getUserRowById(userId)), ...response };
}

// Sends a fresh activation link to an account that has not been activated yet.
async function sendNewActivationEmail({ requester, user, token, description = 'Activation email sent to the updated email address.' }) {
  let emailResult;
  try {
    const activationToken = token || await createActivationTokenForUser(user.user_id, user.email);
    emailResult = activationToken
      ? await sendActivationEmail({ to: user.email, activationLink: buildActivationLink(activationToken.rawToken) })
      : { sent: false, skipped: true };
  } catch {
    emailResult = { sent: false, skipped: false, failed: true };
  }
  const sent = Boolean(emailResult.sent) && !(emailResult.rejected?.length > 0)
    && (!Array.isArray(emailResult.accepted) || emailResult.accepted.length > 0);
  await recordAuditLogSafely({ actor: requester, action: AUDIT_ACTIONS.ACTIVATION_EMAIL_RESENT,
    entityType: 'USER_ACCOUNT', entityId: user.user_id, entityReference: user.email,
    description,
    metadata: { account_name: [user.first_name, user.last_name].filter(Boolean).join(' '),
      account_role: user.role, unit: user.full_unit_code, email: user.email,
      delivery_outcome: sent ? 'Sent' : emailResult.skipped ? 'Not sent (skipped)' : 'Failed' } });
  return { sent, skipped: Boolean(emailResult.skipped), failed: !sent && !emailResult.skipped };
}

async function managedAccountWithPendingChange({ requester, userId }) {
  const user = await getUserRowById(userId);
  if (!user) return { error: "USER_NOT_FOUND" };
  if (!canManageRole(requester.role, user.role)) return { error: "FORBIDDEN" };
  if (!user.pending_email_request_id) return { error: "NO_PENDING_EMAIL_CHANGE" };
  return { user };
}

export async function resendManagedEmailChange({ requester, userId }) {
  const found = await managedAccountWithPendingChange({ requester, userId });
  if (found.error) return found;
  const { user } = found;
  if (user.status !== "ACTIVE") return { error: "EMAIL_CHANGE_DEACTIVATED" };
  if (await emailExists(user.pending_email.toLowerCase(), userId)) return { error: "EMAIL_ALREADY_EXISTS" };

  const client = await pool.connect();
  let renewed;
  try {
    await client.query("BEGIN");
    const request = await getOpenEmailChange(userId, client);
    if (!request) {
      await client.query("ROLLBACK");
      return { error: "NO_PENDING_EMAIL_CHANGE" };
    }
    renewed = await renewEmailChangeRequest({ client, request });
    await recordAuditLog({
      client,
      actor: requester,
      action: AUDIT_ACTIONS.EMAIL_CHANGE_RESENT,
      entityType: "USER_ACCOUNT",
      entityId: userId,
      entityReference: user.email,
      description: `Email verification link resent for ${user.role} account ${user.email}.`,
      metadata: { account_name: [user.first_name, user.last_name].filter(Boolean).join(" "), account_role: user.role,
        unit: user.full_unit_code, pending_email: request.new_email }
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const delivery = await sendEmailChangeMessages({ ...renewed });
  return { user: toSafeUser(await getUserRowById(userId)), emailChange: { email: renewed.request.new_email, ...delivery } };
}

export async function cancelManagedEmailChange({ requester, userId, reason }) {
  const found = await managedAccountWithPendingChange({ requester, userId });
  if (found.error) return found;
  const { user } = found;
  const cancelled = await cancelOpenEmailChange(userId);
  if (!cancelled) return { error: "NO_PENDING_EMAIL_CHANGE" };
  await recordAuditLogSafely({
    actor: requester,
    action: AUDIT_ACTIONS.EMAIL_CHANGE_CANCELLED,
    entityType: "USER_ACCOUNT",
    entityId: userId,
    entityReference: user.email,
    description: `Pending email change cancelled for ${user.role} account ${user.email}.`,
    metadata: { account_name: [user.first_name, user.last_name].filter(Boolean).join(" "), account_role: user.role,
      unit: user.full_unit_code, pending_email: cancelled.new_email, ...(reason ? { reason } : {}) }
  });
  return { user: toSafeUser(await getUserRowById(userId)) };
}

async function deactivationIssues(client, userId) {
  const { rows } = await client.query(`SELECT d.dispute_id, d.dispute_reference, d.status,
    CASE WHEN d.status = 'IN_REVIEW_ADMIN' THEN COALESCE(d.investigation_admin_user_id = $1, FALSE) OR (u.role = 'ADMIN' AND NOT EXISTS (
      SELECT 1 FROM dispute_collaborators other JOIN users staff ON staff.user_id = other.user_id
      WHERE other.dispute_id = d.dispute_id AND other.user_id <> $1 AND other.joined_at IS NOT NULL
        AND other.ended_at IS NULL AND staff.status = 'ACTIVE' AND staff.role = 'ADMIN'))
    ELSE NOT EXISTS (
      SELECT 1 FROM dispute_collaborators other JOIN users staff ON staff.user_id = other.user_id
      WHERE other.dispute_id = d.dispute_id AND other.user_id <> $1 AND other.joined_at IS NOT NULL
        AND other.ended_at IS NULL AND staff.status = 'ACTIVE' AND staff.role IN ('ADMIN', 'GUARD')) END AS requires_handover
    FROM disputes d JOIN users u ON u.user_id = $1
    WHERE d.deleted_at IS NULL AND d.status IN ('IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN')
      AND (EXISTS (SELECT 1 FROM dispute_collaborators dc WHERE dc.dispute_id = d.dispute_id AND dc.user_id = $1
        AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL)
        OR (d.status = 'IN_REVIEW_ADMIN' AND d.investigation_admin_user_id = $1))
    ORDER BY d.status, d.dispute_reference`, [userId]);
  return rows;
}

export async function getManagedUserDeactivationIssues({ requester, userId }) {
  if (requester.user_id === userId) return { error: 'CANNOT_UPDATE_SELF_STATUS' };
  const user = await getUserRowById(userId);
  if (!user) return { error: 'USER_NOT_FOUND' };
  if (!canManageRole(requester.role, user.role)) return { error: 'FORBIDDEN' };
  if (user.role === 'RESIDENT') {
    const { rows: [residentImpact] } = await pool.query(`
      SELECT (SELECT COUNT(*)::int FROM parcels
        WHERE resident_user_id = $1 AND deleted_at IS NULL AND status IN ('PENDING', 'PENDING_COLLECTION')) AS uncollected_parcels,
        (SELECT COUNT(*)::int FROM disputes
        WHERE resident_user_id = $1 AND deleted_at IS NULL AND status <> 'RESOLVED') AS open_issues
    `, [userId]);
    return { issues: [], resident_impact: residentImpact };
  }
  return { issues: user.status === 'ACTIVE' && ['ADMIN', 'GUARD'].includes(user.role) ? await deactivationIssues(pool, userId) : [] };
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

  let statusChange;
  let previousStatus;
  let nextStatus = normalizedStatus;
  let activationToken;
  const checkHandover = normalizedStatus === 'DEACTIVATED' && ['ADMIN', 'GUARD'].includes(currentUser.role);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [locked] } = await client.query(
      'SELECT status, password_hash IS NOT NULL AS has_password FROM users WHERE user_id = $1 FOR UPDATE', [userId]);
    if (!locked) {
      await client.query('ROLLBACK');
      return { error: 'USER_NOT_FOUND' };
    }
    previousStatus = locked.status;
    if (normalizedStatus === 'ACTIVE' && !locked.has_password) nextStatus = 'PENDING_ACTIVATION';
    if (checkHandover && previousStatus === 'ACTIVE') {
      await client.query(`SELECT d.dispute_id FROM disputes d WHERE d.deleted_at IS NULL
        AND d.status IN ('IN_REVIEW_GUARD', 'ESCALATED', 'IN_REVIEW_ADMIN')
        AND (d.investigation_admin_user_id = $1 OR EXISTS (SELECT 1 FROM dispute_collaborators dc
          WHERE dc.dispute_id = d.dispute_id AND dc.user_id = $1 AND dc.joined_at IS NOT NULL AND dc.ended_at IS NULL))
        ORDER BY d.dispute_id FOR UPDATE`, [userId]);
      const issues = await deactivationIssues(client, userId);
      if (issues.some(issue => issue.requires_handover)) {
        await client.query('ROLLBACK');
        return { error: 'ISSUE_HANDOVER_REQUIRED', issues };
      }
    }
    statusChange = await client.query(
      `
        UPDATE users
        SET status = $1
        WHERE user_id = $2 AND status IS DISTINCT FROM $1
        RETURNING user_id, email
      `,
      [nextStatus, userId]
    );
    if (statusChange.rowCount && nextStatus === 'PENDING_ACTIVATION') {
      activationToken = await rotateActivationToken(client, userId);
    } else if (nextStatus === 'DEACTIVATED') {
      await invalidateActivationTokens(client, userId);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505' && error.constraint === 'users_one_resident_per_unit_idx') return { error: 'UNIT_ALREADY_HAS_RESIDENT' };
    throw error;
  } finally {
    client.release();
  }
  if (statusChange.rowCount === 0) {
    return {
      user: toSafeUser(await getUserRowById(userId)),
      statusEmail: { sent: false, skipped: true, reason: "STATUS_UNCHANGED" }
    };
  }
  if (normalizedStatus === 'DEACTIVATED') {
    await revokeAllSessions(userId);
    // A deactivated account cannot verify a new email, so a pending change is withdrawn.
    if (currentUser.pending_email_request_id) {
      await cancelManagedEmailChange({ requester, userId, reason: 'Account deactivated' });
    }
  }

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
      changes: { status: { before: previousStatus, after: nextStatus } }
    }
  });

  if (activationToken) {
    const activationEmail = await sendNewActivationEmail({
      requester, user: { ...updatedUser, email: statusChange.rows[0].email }, token: activationToken,
      description: 'Activation email requested after restoring a deactivated account.'
    });
    return { user: toSafeUser(updatedUser), activationEmail };
  }

  if (nextStatus === 'DEACTIVATED' && previousStatus === 'PENDING_ACTIVATION') {
    return {
      user: toSafeUser(updatedUser),
      statusEmail: { sent: false, skipped: true, reason: 'NEVER_ACTIVATED' }
    };
  }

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

  const activationToken = await createActivationTokenForUser(userId, user.email);
  if (!activationToken) return { error: "ACCOUNT_CHANGED" };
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
    user: toSafeUser(await getUserRowById(userId)),
    ...getDevelopmentActivationData(activationToken.rawToken)
  };
}
