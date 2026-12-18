import { pool } from "../db/pool.js";
import { buildPasswordResetLink, sendPasswordResetEmail } from "./email.service.js";
import { comparePassword, hashPassword } from "../utils/password.js";
import { validatePasswordStrength } from "../utils/passwordValidation.js";
import { AUDIT_ACTIONS, recordAuditLog } from "./audit.service.js";
import { generateSecureToken, hashToken } from "../utils/token.js";
import { revokeAllSessions } from './authSession.service.js';
import { disconnectAuthSessions } from '../realtime/socket.js';
import { deliverNotificationsInBackground, persistAccountSecurityNotice } from './notification.service.js';

const RESET_TOKEN_EXPIRY_MINUTES = 15;
const FORGOT_PASSWORD_MESSAGE =
  "If the email is registered and active, password reset instructions will be sent.";

export async function createPasswordResetToken({ email, requireDelivery = false }) {
  const normalizedEmail = email.trim().toLowerCase();
  const userResult = await pool.query(
    `
      SELECT user_id, status
      FROM users
      WHERE LOWER(email) = $1
      LIMIT 1
    `,
    [normalizedEmail]
  );

  const user = userResult.rows[0];

  if (!user || user.status !== "ACTIVE") {
    return {
      ...(requireDelivery ? { error: 'ACCOUNT_UNAVAILABLE' } : {}),
      message: FORGOT_PASSWORD_MESSAGE
    };
  }

  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `
        UPDATE password_reset_tokens
        SET used_at = NOW()
        WHERE user_id = $1
          AND used_at IS NULL
      `,
      [user.user_id]
    );

    await client.query(
      `
        INSERT INTO password_reset_tokens (
          user_id,
          token_hash,
          expires_at
        )
        VALUES ($1, $2, NOW() + INTERVAL '15 minutes')
      `,
      [user.user_id, tokenHash]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const response = { message: FORGOT_PASSWORD_MESSAGE };

  if (process.env.NODE_ENV === "development") {
    response.developmentResetToken = rawToken;
    response.expiresInMinutes = RESET_TOKEN_EXPIRY_MINUTES;
  }

  try {
    const emailResult = await sendPasswordResetEmail({ to: normalizedEmail, resetLink: buildPasswordResetLink(rawToken) });

    if (requireDelivery && emailResult.reason === 'SMTP_NOT_CONFIGURED') return { error: 'EMAIL_UNAVAILABLE' };
    if (requireDelivery && emailResult.rejected?.length) return { error: 'EMAIL_REJECTED' };
    if (requireDelivery && (!emailResult.sent || !emailResult.accepted?.length)) return { error: 'EMAIL_SEND_FAILED' };

    if (process.env.NODE_ENV === "development") {
      response.email = { sent: emailResult.sent, skipped: emailResult.skipped || false };
    }
  } catch (error) {
    const code = error?.code;
    const safeCode = typeof code === 'string' && /^[A-Z0-9_]+$/.test(code) ? ` (${code})` : '';
    console.error(`Password reset email failed to send${safeCode}.`);
    if (requireDelivery) {
      if (['EDNS', 'ECONNECTION', 'ECONNREFUSED', 'ESOCKET', 'ETIMEDOUT'].includes(code)) return { error: 'EMAIL_CONNECTION_FAILED' };
      if (code === 'EAUTH') return { error: 'EMAIL_UNAVAILABLE' };
      if (code === 'EENVELOPE' || Number(error?.responseCode) >= 500) return { error: 'EMAIL_REJECTED' };
      return { error: 'EMAIL_SEND_FAILED' };
    }

    if (process.env.NODE_ENV === "development") response.email = { sent: false, error: 'EMAIL_SEND_FAILED' };
  }
  return response;
}

export async function resetPassword({ token, newPassword, device }) {
  const passwordValidation = validatePasswordStrength(newPassword);

  if (!passwordValidation.isValid) {
    return {
      error: "WEAK_PASSWORD",
      passwordErrors: passwordValidation.errors
    };
  }

  const tokenHash = hashToken(token.trim());
  const client = await pool.connect();
  let notice, resetUserId;

  try {
    await client.query("BEGIN");

    const tokenResult = await client.query(
      `
        SELECT
          token_id,
          user_id,
          expires_at,
          used_at
        FROM password_reset_tokens
        WHERE token_hash = $1
        LIMIT 1
      `,
      [tokenHash]
    );

    const resetToken = tokenResult.rows[0];

    if (!resetToken) {
      await client.query("ROLLBACK");
      return {
        error: "INVALID_TOKEN"
      };
    }

    if (resetToken.used_at) {
      await client.query("ROLLBACK");
      return {
        error: "TOKEN_USED"
      };
    }

    if (new Date(resetToken.expires_at) <= new Date()) {
      await client.query("ROLLBACK");
      return {
        error: "TOKEN_EXPIRED"
      };
    }

    const userResult = await client.query(
      `
        SELECT user_id, status, password_hash, role, email
        FROM users
        WHERE user_id = $1
        LIMIT 1
      `,
      [resetToken.user_id]
    );

    const user = userResult.rows[0];

    if (!user) {
      await client.query("ROLLBACK");
      return {
        error: "USER_NOT_FOUND"
      };
    }

    if (user.status === "DEACTIVATED") {
      await client.query("ROLLBACK");
      return {
        error: "USER_DEACTIVATED"
      };
    }

    const isSamePassword = await comparePassword(newPassword, user.password_hash);

    if (isSamePassword) {
      await client.query("ROLLBACK");
      return {
        error: "SAME_PASSWORD"
      };
    }

    const passwordHash = await hashPassword(newPassword);

    await client.query(
      `
        UPDATE users
        SET password_hash = $1
        WHERE user_id = $2
      `,
      [passwordHash, user.user_id]
    );
    await revokeAllSessions(user.user_id, client);

    await client.query(
      `
        UPDATE password_reset_tokens
        SET used_at = NOW()
        WHERE token_id = $1
      `,
      [resetToken.token_id]
    );

    const { auditLog } = await recordAuditLog({
      client,
      actor: { user_id: user.user_id, role: user.role },
      action: AUDIT_ACTIONS.PASSWORD_RESET_COMPLETED,
      entityType: "USER_ACCOUNT",
      entityId: user.user_id,
      entityReference: user.email,
      description: `${user.role} account ${user.email} completed a password reset.`,
      metadata: { account_role: user.role, device }
    });

    notice = await persistAccountSecurityNotice({ client, recipientUserId: user.user_id, type: 'PASSWORD_RESET_COMPLETED', auditLog });
    await client.query("COMMIT");
    resetUserId = user.user_id;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  disconnectAuthSessions(resetUserId);
  deliverNotificationsInBackground(notice, 'password reset');
  return { success: true };
}
