import { pool } from "../db/pool.js";
import { generateSecureToken, hashToken } from "../utils/token.js";
import { maskedLoginEmail } from "../utils/loginAudit.js";
import {
  buildEmailChangeVerificationLink,
  sendEmailChangeRequestedEmail,
  sendEmailChangeVerificationEmail
} from "./email.service.js";
import { AUDIT_ACTIONS, recordAuditLog } from "./audit.service.js";
import { deliverNotificationsInBackground, persistAccountSecurityNotice } from "./notification.service.js";

// A self-service change is confirmed straight away by the person at the screen.
// A change made by management may reach the resident later, so its link lasts longer.
export const EMAIL_CHANGE_EXPIRY_MINUTES = Object.freeze({ SELF: 30, MANAGEMENT: 24 * 60 });

const OPEN_REQUEST = "completed_at IS NULL AND cancelled_at IS NULL";

// Columns for account queries that LEFT JOIN email_change_requests AS pending_change.
export const PENDING_EMAIL_CHANGE_COLUMNS = `
  pending_change.request_id AS pending_email_request_id,
  pending_change.new_email AS pending_email,
  pending_change.source AS pending_email_source,
  pending_change.sent_at AS pending_email_sent_at,
  pending_change.expires_at AS pending_email_expires_at
`;
export const PENDING_EMAIL_CHANGE_JOIN = `
  LEFT JOIN email_change_requests pending_change
    ON pending_change.user_id = u.user_id
    AND pending_change.completed_at IS NULL
    AND pending_change.cancelled_at IS NULL
`;

export function toPendingEmailChange(row) {
  if (!row?.pending_email_request_id) return null;
  return {
    email: row.pending_email,
    source: row.pending_email_source,
    sent_at: row.pending_email_sent_at,
    expires_at: row.pending_email_expires_at,
    expired: new Date(row.pending_email_expires_at).getTime() <= Date.now()
  };
}

export async function isEmailUsedByAnotherUser(email, userId, client = pool) {
  const result = await client.query(
    "SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND user_id <> $2 LIMIT 1",
    [email, userId]
  );
  return result.rowCount > 0;
}

export async function getOpenEmailChange(userId, client = pool) {
  const result = await client.query(
    `SELECT * FROM email_change_requests WHERE user_id = $1 AND ${OPEN_REQUEST} LIMIT 1`,
    [userId]
  );
  return result.rows[0] || null;
}

// Call inside a transaction. Any earlier open request is cancelled, so only the newest link works.
export async function openEmailChangeRequest({ client, user, newEmail, source, requestedBy }) {
  await client.query(
    `UPDATE email_change_requests SET cancelled_at = NOW() WHERE user_id = $1 AND ${OPEN_REQUEST}`,
    [user.user_id]
  );
  const rawToken = generateSecureToken();
  const result = await client.query(
    `
      INSERT INTO email_change_requests (
        user_id, new_email, previous_email, token_hash, source, requested_by, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, NOW() + make_interval(mins => $7))
      RETURNING *
    `,
    [user.user_id, newEmail, user.email, hashToken(rawToken), source, requestedBy || null,
      EMAIL_CHANGE_EXPIRY_MINUTES[source]]
  );
  return { request: result.rows[0], rawToken };
}

// Call inside a transaction. Issues a new link for the open request and restarts its expiry.
export async function renewEmailChangeRequest({ client, request }) {
  const rawToken = generateSecureToken();
  const result = await client.query(
    `
      UPDATE email_change_requests
      SET token_hash = $2, sent_at = NOW(), expires_at = NOW() + make_interval(mins => $3)
      WHERE request_id = $1
      RETURNING *
    `,
    [request.request_id, hashToken(rawToken), EMAIL_CHANGE_EXPIRY_MINUTES[request.source]]
  );
  return { request: result.rows[0], rawToken };
}

export async function cancelOpenEmailChange(userId, client = pool) {
  const result = await client.query(
    `UPDATE email_change_requests SET cancelled_at = NOW() WHERE user_id = $1 AND ${OPEN_REQUEST} RETURNING *`,
    [userId]
  );
  return result.rows[0] || null;
}

function deliveryOutcome(result) {
  const accepted = !Array.isArray(result?.accepted) || result.accepted.length > 0;
  if (result?.sent && accepted && !(result.rejected?.length > 0)) return { sent: true };
  return { sent: false, skipped: Boolean(result?.skipped), failed: !result?.skipped };
}

async function safely(send) {
  try {
    return deliveryOutcome(await send());
  } catch {
    return { sent: false, skipped: false, failed: true };
  }
}

// Sends the verification link to the new address and, when asked, a notice to the current address.
export async function sendEmailChangeMessages({ request, rawToken, notifyCurrentEmail = false }) {
  const verification = await safely(() => sendEmailChangeVerificationEmail({
    to: request.new_email,
    verificationLink: buildEmailChangeVerificationLink(rawToken),
    source: request.source
  }));
  const currentEmailNotice = notifyCurrentEmail && (verification.sent || request.source === "MANAGEMENT")
    ? await safely(() => sendEmailChangeRequestedEmail({
      to: request.previous_email,
      maskedNewEmail: maskedLoginEmail(request.new_email),
      source: request.source
    }))
    : null;
  return { verification, currentEmailNotice };
}

export async function confirmEmailChangeRequest({ token }) {
  if (typeof token !== "string" || !token.trim()) return { error: "INVALID_EMAIL_CHANGE_TOKEN" };
  const client = await pool.connect();
  let notice;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `
        SELECT ecr.*, u.status, u.email AS current_email, u.role, u.first_name, u.last_name,
          units.full_unit_code
        FROM email_change_requests ecr
        JOIN users u ON u.user_id = ecr.user_id
        LEFT JOIN units ON units.unit_id = u.unit_id
        WHERE ecr.token_hash = $1
        LIMIT 1
        FOR UPDATE OF ecr, u
      `,
      [hashToken(token.trim())]
    );
    const request = result.rows[0];
    if (!request || request.completed_at || request.cancelled_at
      || new Date(request.expires_at).getTime() <= Date.now()) {
      await client.query("ROLLBACK");
      return { error: "INVALID_EMAIL_CHANGE_TOKEN" };
    }
    if (request.status === "DEACTIVATED") {
      await client.query("ROLLBACK");
      return { error: "USER_DEACTIVATED" };
    }
    // The address may have been taken by another account since the request was made.
    if (await isEmailUsedByAnotherUser(request.new_email, request.user_id, client)) {
      await client.query("ROLLBACK");
      return { error: "EMAIL_ALREADY_EXISTS" };
    }

    await client.query("UPDATE users SET email = $1 WHERE user_id = $2", [request.new_email, request.user_id]);
    await client.query("UPDATE email_change_requests SET completed_at = NOW() WHERE request_id = $1", [request.request_id]);

    const { auditLog } = await recordAuditLog({
      client,
      actor: { user_id: request.user_id, role: request.role },
      action: AUDIT_ACTIONS.EMAIL_CHANGED,
      entityType: "USER_ACCOUNT",
      entityId: request.user_id,
      entityReference: request.new_email,
      description: `${request.role} account email address was verified and changed.`,
      metadata: {
        account_name: [request.first_name, request.last_name].filter(Boolean).join(" "),
        account_role: request.role,
        unit: request.full_unit_code,
        requested_by: request.source === "MANAGEMENT" ? "Management" : "Account holder",
        changes: { email: { before: request.current_email, after: request.new_email } }
      }
    });
    if (request.current_email.toLowerCase() !== request.new_email.toLowerCase()) {
      notice = await persistAccountSecurityNotice({ client, recipientUserId: request.user_id,
        type: "ACCOUNT_EMAIL_CHANGED", auditLog, previousEmail: request.current_email });
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") return { error: "EMAIL_ALREADY_EXISTS" };
    throw error;
  } finally {
    client.release();
  }
  deliverNotificationsInBackground(notice, 'email changed');
  return { message: "Email address verified and updated successfully." };
}
