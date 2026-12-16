import { pool } from "../db/pool.js";
import { hashPassword } from "../utils/password.js";
import { validatePasswordStrength } from "../utils/passwordValidation.js";
import { generateSecureToken, hashToken } from "../utils/token.js";
import { AUDIT_ACTIONS, recordAuditLog } from "./audit.service.js";
import { ACCOUNT_POLICY_VERSIONS } from "../../shared/accountPolicies.mjs";

const ACTIVATION_TOKEN_EXPIRY_DAYS = 30;

// The caller must hold the user's row lock for the duration of the transaction.
export function invalidateActivationTokens(client, userId) {
  return client.query("UPDATE account_activation_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL", [userId]);
}

// The caller must hold the user's row lock for the duration of the transaction.
export async function rotateActivationToken(client, userId) {
  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  await invalidateActivationTokens(client, userId);
  await client.query(`
    INSERT INTO account_activation_tokens (user_id, token_hash, expires_at, created_at)
    VALUES ($1, $2, clock_timestamp() + make_interval(days => $3), clock_timestamp())
  `, [userId, tokenHash, ACTIVATION_TOKEN_EXPIRY_DAYS]);
  return { rawToken, expiresInDays: ACTIVATION_TOKEN_EXPIRY_DAYS };
}

export async function createActivationTokenForUser(userId, expectedEmail) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [user] } = await client.query(
      "SELECT email, status FROM users WHERE user_id = $1 FOR UPDATE", [userId]);
    if (user?.status !== "PENDING_ACTIVATION" || (expectedEmail && user.email !== expectedEmail)) {
      await client.query("ROLLBACK");
      return null;
    }
    const token = await rotateActivationToken(client, userId);
    await client.query("COMMIT");
    return token;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function activateAccount({ token, newPassword, policyAcceptance }) {
  if (policyAcceptance?.accepted !== true) return { error: "POLICY_ACCEPTANCE_REQUIRED" };
  if (Object.entries(ACCOUNT_POLICY_VERSIONS).some(([key, version]) => policyAcceptance[key] !== version)) {
    return { error: "POLICY_VERSION_CHANGED" };
  }

  const passwordValidation = validatePasswordStrength(newPassword);

  if (!passwordValidation.isValid) {
    return {
      error: "WEAK_PASSWORD",
      passwordErrors: passwordValidation.errors
    };
  }

  const tokenHash = hashToken(token.trim());
  const { rows: [owner] } = await pool.query(
    "SELECT user_id FROM account_activation_tokens WHERE token_hash = $1", [tokenHash]);
  if (!owner) return { error: "INVALID_TOKEN" };
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock the account first, then re-read the token after any resend has committed.
    const { rows: [user] } = await client.query(
      "SELECT user_id, email, status, role FROM users WHERE user_id = $1 FOR UPDATE", [owner.user_id]);
    if (!user || user.status !== "PENDING_ACTIVATION") {
      await client.query("ROLLBACK");
      return { error: user?.status === "DEACTIVATED" ? "USER_DEACTIVATED" : "TOKEN_USED" };
    }

    const tokenResult = await client.query(
      `
        SELECT
          token_id,
          user_id,
          expires_at,
          used_at
        FROM account_activation_tokens
        WHERE token_hash = $1
        LIMIT 1
      `,
      [tokenHash]
    );

    const activationToken = tokenResult.rows[0];

    if (!activationToken) {
      await client.query("ROLLBACK");
      return {
        error: "INVALID_TOKEN"
      };
    }

    if (activationToken.used_at) {
      await client.query("ROLLBACK");
      return {
        error: "TOKEN_USED"
      };
    }

    if (new Date(activationToken.expires_at) <= new Date()) {
      await client.query("ROLLBACK");
      return {
        error: "TOKEN_EXPIRED"
      };
    }

    const { rows: [latest] } = await client.query(`
      SELECT token_id FROM account_activation_tokens WHERE user_id = $1
      ORDER BY created_at DESC, token_id DESC LIMIT 1
    `, [user.user_id]);
    if (latest?.token_id !== activationToken.token_id) {
      await client.query("ROLLBACK");
      return { error: "TOKEN_USED" };
    }

    const passwordHash = await hashPassword(newPassword);

    await client.query(
      `
        UPDATE users
        SET
          password_hash = $1,
          status = 'ACTIVE'
        WHERE user_id = $2
      `,
      [passwordHash, user.user_id]
    );

    await invalidateActivationTokens(client, user.user_id);

    await recordAuditLog({
      client,
      actor: { user_id: user.user_id, role: user.role },
      action: AUDIT_ACTIONS.ACCOUNT_ACTIVATED,
      entityType: "USER_ACCOUNT",
      entityId: user.user_id,
      entityReference: user.email,
      description: `${user.role} account ${user.email} completed activation.`,
      metadata: {
        account_role: user.role,
        changes: { status: { before: user.status, after: "ACTIVE" } },
        policy_acceptance: ACCOUNT_POLICY_VERSIONS
      }
    });

    await client.query("COMMIT");

    return {
      success: true
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
