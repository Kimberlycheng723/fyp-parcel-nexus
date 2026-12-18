import { pool } from "../db/pool.js";
import {
  PENDING_EMAIL_CHANGE_COLUMNS,
  PENDING_EMAIL_CHANGE_JOIN,
  cancelOpenEmailChange,
  confirmEmailChangeRequest,
  openEmailChangeRequest,
  sendEmailChangeMessages,
  toPendingEmailChange
} from "./emailChange.service.js";
import { comparePassword, hashPassword } from "../utils/password.js";
import { validatePasswordStrength } from "../utils/passwordValidation.js";
import { isValidEmail } from "../utils/userValidation.js";
import { AUDIT_ACTIONS, recordAuditLog, recordAuditLogSafely } from "./audit.service.js";
import { deliverNotificationsInBackground, persistAccountSecurityNotice } from './notification.service.js';

const PROFILE_COLUMNS = `
  u.user_id,
  u.email,
  u.first_name,
  u.last_name,
  u.phone_number,
  u.role,
  u.unit_id,
  u.status,
  u.created_at,
  u.updated_at,
  u.profile_photo_updated_at,
  units.block,
  units.floor,
  units.unit_number,
  units.full_unit_code
`;

function normalizeOptionalName(value) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmedValue = value.trim();
  return trimmedValue === "" ? null : trimmedValue;
}

function normalizeRequiredString(value) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim();
}

function toProfile(row) {
  return {
    user_id: row.user_id,
    email: row.email,
    first_name: row.first_name,
    last_name: row.last_name,
    phone_number: row.phone_number,
    role: row.role,
    unit_id: row.unit_id,
    status: row.status,
    pending_email_change: toPendingEmailChange(row),
    created_at: row.created_at,
    updated_at: row.updated_at,
    profile_photo_updated_at: row.profile_photo_updated_at,
    unit: row.unit_id
      ? {
          unit_id: row.unit_id,
          block: row.block,
          floor: row.floor,
          unit_number: row.unit_number,
          full_unit_code: row.full_unit_code
        }
      : null
  };
}

export async function getProfileByUserId(userId) {
  const result = await pool.query(
    `
      SELECT ${PROFILE_COLUMNS}, ${PENDING_EMAIL_CHANGE_COLUMNS}
      FROM users u
      LEFT JOIN units ON units.unit_id = u.unit_id
      ${PENDING_EMAIL_CHANGE_JOIN}
      WHERE u.user_id = $1
      LIMIT 1
    `,
    [userId]
  );

  const profile = result.rows[0];

  if (!profile) {
    return null;
  }

  return toProfile(profile);
}

export async function updateProfile({ requester, userId, updates }) {
  const currentProfile = await getProfileByUserId(userId);

  if (!currentProfile) {
    return {
      error: "PROFILE_NOT_FOUND"
    };
  }

  if (Object.hasOwn(updates, 'email')) {
    const email = normalizeRequiredString(updates.email).toLowerCase();
    if (!email) return { error: 'EMAIL_REQUIRED' };
    if (!isValidEmail(email)) return { error: 'INVALID_EMAIL' };
    if (email !== currentProfile.email.toLowerCase()) return { error: 'EMAIL_NOT_VERIFIED' };
  }

  const phoneNumber = normalizeRequiredString(updates.phone_number ?? currentProfile.phone_number);
  const hasFullName = currentProfile.role !== 'RESIDENT' && Object.hasOwn(updates, 'full_name');
  const fullName = hasFullName && typeof updates.full_name === 'string' ? updates.full_name.trim().replace(/\s+/g, ' ') : '';
  if (hasFullName && !fullName) return { error: 'NAME_REQUIRED' };
  if (hasFullName && fullName.length > 160) return { error: 'INVALID_PROFILE_FIELDS', fieldErrors: { full_name: 'Full name must be 160 characters or fewer.' } };
  const nameParts = fullName.split(' ');
  const keepName = currentProfile.role === 'RESIDENT' || (hasFullName && fullName === [currentProfile.first_name, currentProfile.last_name].filter(Boolean).join(' ').replace(/\s+/g, ' '));
  const firstName = keepName ? currentProfile.first_name : hasFullName ? nameParts[0] : normalizeOptionalName(updates.first_name ?? currentProfile.first_name);
  const lastName = keepName ? currentProfile.last_name : hasFullName ? nameParts.slice(1).join(' ') || null : normalizeOptionalName(updates.last_name ?? currentProfile.last_name);

  if (!phoneNumber) {
    return {
      error: "PHONE_REQUIRED"
    };
  }

  if (currentProfile.role !== "RESIDENT" && !firstName) {
    return {
      error: "NAME_REQUIRED"
    };
  }
  const fieldErrors = {};
  if (phoneNumber.length > 25 || !/^\+?[0-9 ()-]{7,25}$/.test(phoneNumber)) fieldErrors.phone_number = 'Enter a valid phone number.';
  if ((firstName?.length || 0) > 80 || (lastName?.length || 0) > 80) fieldErrors.full_name = 'Each name part must be 80 characters or fewer.';
  if (Object.keys(fieldErrors).length) return { error: 'INVALID_PROFILE_FIELDS', fieldErrors };

  await pool.query(
    `
      UPDATE users
      SET
        phone_number = $1,
        first_name = $2,
        last_name = $3
      WHERE user_id = $4
    `,
    [phoneNumber, firstName, lastName, userId]
  );

  const updatedProfile = await getProfileByUserId(userId);
  return {
    profile: updatedProfile
  };
}

async function isEmailUsedByAnotherUser(email, userId, client = pool) {
  const emailResult = await client.query(
    `
      SELECT user_id
      FROM users
      WHERE LOWER(email) = $1
        AND user_id <> $2
      LIMIT 1
    `,
    [email, userId]
  );

  return Boolean(emailResult.rows[0]);
}

export async function requestEmailChange({ userId, email, currentPassword }) {
  if (typeof currentPassword !== "string" || !currentPassword.trim()) {
    return { error: "CURRENT_PASSWORD_REQUIRED" };
  }

  const currentProfile = await getProfileByUserId(userId);

  if (!currentProfile) {
    return {
      error: "PROFILE_NOT_FOUND"
    };
  }

  const normalizedEmail = normalizeRequiredString(email).toLowerCase();

  if (!normalizedEmail) {
    return {
      error: "EMAIL_REQUIRED"
    };
  }

  if (!isValidEmail(normalizedEmail)) {
    return {
      error: "INVALID_EMAIL"
    };
  }

  if (normalizedEmail === currentProfile.email.toLowerCase()) {
    return {
      message: "This is already your registered email address.",
      unchanged: true
    };
  }

  const credentials = await pool.query("SELECT password_hash FROM users WHERE user_id = $1", [userId]);
  if (!(await comparePassword(currentPassword, credentials.rows[0]?.password_hash))) {
    return { error: "INVALID_CURRENT_PASSWORD" };
  }

  if (await isEmailUsedByAnotherUser(normalizedEmail, userId)) {
    return {
      error: "EMAIL_ALREADY_EXISTS"
    };
  }

  const client = await pool.connect();
  let opened;
  try {
    await client.query("BEGIN");
    opened = await openEmailChangeRequest({ client, user: currentProfile, newEmail: normalizedEmail,
      source: "SELF", requestedBy: userId });
    await recordAuditLog({
      client,
      actor: { user_id: userId, role: currentProfile.role },
      action: AUDIT_ACTIONS.EMAIL_CHANGE_REQUESTED,
      entityType: "USER_ACCOUNT",
      entityId: userId,
      entityReference: currentProfile.email,
      description: `${currentProfile.role} account requested an email change.`,
      metadata: {
        account_name: [currentProfile.first_name, currentProfile.last_name].filter(Boolean).join(" "),
        account_role: currentProfile.role,
        unit: currentProfile.unit?.full_unit_code,
        changes: { email: { before: currentProfile.email, after: normalizedEmail } }
      }
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const { verification } = await sendEmailChangeMessages({ ...opened, notifyCurrentEmail: true });
  if (!verification.sent) {
    // Nothing reached the new address, so the request is withdrawn rather than left pending.
    await cancelOpenEmailChange(userId);
    return {
      error: "EMAIL_VERIFICATION_SEND_FAILED"
    };
  }

  return {
    message: "Verification email sent. Please check your new email address to confirm the change."
  };
}

export function confirmEmailChange({ token }) {
  return confirmEmailChangeRequest({ token });
}

export async function changeOwnPassword({ userId, currentPassword, newPassword, device }) {
  const passwordValidation = validatePasswordStrength(newPassword);

  if (!passwordValidation.isValid) {
    return {
      error: "WEAK_PASSWORD",
      passwordErrors: passwordValidation.errors
    };
  }

  const userResult = await pool.query(
    `
      SELECT password_hash, role, email
      FROM users
      WHERE user_id = $1
      LIMIT 1
    `,
    [userId]
  );

  const user = userResult.rows[0];

  if (!user) {
    return {
      error: "PROFILE_NOT_FOUND"
    };
  }

  const passwordMatches = await comparePassword(currentPassword, user.password_hash);

  if (!passwordMatches) {
    return {
      error: "INVALID_CURRENT_PASSWORD"
    };
  }

  const passwordHash = await hashPassword(newPassword);

  await pool.query(
    `
      UPDATE users
      SET password_hash = $1
      WHERE user_id = $2
    `,
    [passwordHash, userId]
  );

  const audit = await recordAuditLogSafely({
    actor: { user_id: userId, role: user.role },
    action: AUDIT_ACTIONS.PASSWORD_CHANGED,
    entityType: "USER_ACCOUNT",
    entityId: userId,
    entityReference: user.email,
    description: `${user.role} account ${user.email} changed its password.`,
    metadata: { account_role: user.role, device }
  });

  if (audit?.auditLog) {
    try {
      const notice = await persistAccountSecurityNotice({ recipientUserId: userId, type: 'PASSWORD_CHANGED', auditLog: audit.auditLog });
      deliverNotificationsInBackground(notice, 'password changed');
    } catch {
      console.error('Unable to save password change notification.');
    }
  }

  return {
    success: true
  };
}
