import { activateAccount } from "../services/activation.service.js";
import { getSafeUserById, loginWithEmailAndPassword } from "../services/auth.service.js";
import { createPasswordResetToken, resetPassword } from "../services/passwordReset.service.js";
import { AUDIT_ACTIONS, recordAuditLogSafely } from "../services/audit.service.js";
import { describeDevice, listActiveSessions, renameOwnSession, revokeAllSessions, revokeOwnSession, revokeOtherSessions } from '../services/authSession.service.js';
import { disconnectAuthSessions } from '../realtime/socket.js';
import { BROWSER_COOKIE, browserCookieOptions, readBrowserToken } from '../utils/securityAlerts.js';
import { loginAuditTarget } from '../utils/loginAudit.js';

function isBlank(value) {
  return typeof value !== "string" || value.trim() === "";
}

function activationErrorResponse(result) {
  if (result.error === "POLICY_ACCEPTANCE_REQUIRED") {
    return { status: 400, body: { message: "Read the Privacy Notice and agree to the Terms of Use to activate your account." } };
  }
  if (result.error === "POLICY_VERSION_CHANGED") {
    return { status: 409, body: { message: "The account policies have changed. Reload this page to review the latest versions." } };
  }

  if (result.error === "WEAK_PASSWORD") {
    return {
      status: 400,
      body: {
        message: "Password does not meet strength requirements.",
        errors: result.passwordErrors
      }
    };
  }

  if (result.error === "TOKEN_USED") {
    return {
      status: 400,
      body: {
        message: "Activation token has already been used."
      }
    };
  }

  if (result.error === "TOKEN_EXPIRED") {
    return {
      status: 400,
      body: {
        message: "Activation token has expired."
      }
    };
  }

  if (result.error === "USER_DEACTIVATED") {
    return {
      status: 403,
      body: {
        message: "Account has been deactivated."
      }
    };
  }

  return {
    status: 400,
    body: {
      message: "Activation token is invalid."
    }
  };
}

function passwordResetErrorResponse(result) {
  if (result.error === "WEAK_PASSWORD") {
    return {
      status: 400,
      body: {
        message: "Password does not meet strength requirements.",
        errors: result.passwordErrors
      }
    };
  }

  if (result.error === "TOKEN_USED") {
    return {
      status: 400,
      body: {
        message: "Password reset token has already been used."
      }
    };
  }

  if (result.error === "TOKEN_EXPIRED") {
    return {
      status: 400,
      body: {
        message: "Password reset token has expired."
      }
    };
  }

  if (result.error === "USER_DEACTIVATED") {
    return {
      status: 403,
      body: {
        message: "Account has been deactivated."
      }
    };
  }

  if (result.error === "SAME_PASSWORD") {
    return {
      status: 400,
      body: {
        message: "New password cannot be the same as your current password."
      }
    };
  }

  return {
    status: 400,
    body: {
      message: "Password reset token is invalid."
    }
  };
}

export async function login(req, res) {
  const { email, password, remember } = req.body || {};

  if (isBlank(email) || isBlank(password)) {
    return res.status(400).json({
      message: "Email and password are required."
    });
  }

  const result = await loginWithEmailAndPassword({ email, password, remember: remember === true, userAgent: req.get('user-agent'), deviceModel: req.get('x-device-model'), browserToken: readBrowserToken(req.get('cookie')) });

  if (result.error) {
    if (result.failureReason) {
      const target = loginAuditTarget(result.target, email);
      await recordAuditLogSafely({
        action: AUDIT_ACTIONS.LOGIN_FAILED, entityType: 'USER_ACCOUNT', entityId: result.target?.user_id,
        entityReference: target.reference, description: 'Sign-in attempt rejected.',
        metadata: { ...target.metadata, failure_reason: result.failureReason, device: describeDevice(req.get('user-agent'), req.get('x-device-model')).name }
      });
    }
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  res.cookie(BROWSER_COOKIE, result.browserToken, browserCookieOptions());

  await recordAuditLogSafely({
    actor: result.user,
    action: AUDIT_ACTIONS.LOGIN_SUCCESSFUL,
    entityType: "AUTH_SESSION",
    entityId: result.user.user_id,
    entityReference: result.user.email,
    description: `${result.user.role} account ${result.user.email} signed in.`,
    metadata: { account_role: result.user.role, device: describeDevice(req.get('user-agent'), req.get('x-device-model')).name }
  });

  return res.json({
    accessToken: result.accessToken,
    user: result.user
  });
}

export async function activate(req, res) {
  const { token, newPassword, policyAcceptance } = req.body;

  if (isBlank(token) || isBlank(newPassword)) {
    return res.status(400).json({
      message: "Activation token and new password are required."
    });
  }

  const result = await activateAccount({ token, newPassword, policyAcceptance });

  if (result.error) {
    const response = activationErrorResponse(result);
    return res.status(response.status).json(response.body);
  }

  return res.json({
    message: "Account activated successfully. You can now sign in."
  });
}

export async function forgotPassword(req, res) {
  const { email } = req.body || {};

  if (isBlank(email)) {
    return res.status(400).json({
      message: "Email is required."
    });
  }

  const result = await createPasswordResetToken({ email });

  return res.json({ message: result.message });
}

export async function resetPasswordWithToken(req, res) {
  const { token, newPassword } = req.body;

  if (isBlank(token) || isBlank(newPassword)) {
    return res.status(400).json({
      message: "Password reset token and new password are required."
    });
  }

  const result = await resetPassword({ token, newPassword, device: describeDevice(req.get('user-agent'), req.get('x-device-model')).name });

  if (result.error) {
    const response = passwordResetErrorResponse(result);
    return res.status(response.status).json(response.body);
  }

  return res.json({
    message: "Password reset successfully. You can now sign in with the new password."
  });
}

export async function getCurrentUser(req, res) {
  const user = await getSafeUserById(req.user.user_id);

  if (!user) {
    return res.status(404).json({
      message: "Authenticated user was not found."
    });
  }

  return res.json({
    user
  });
}

export async function logout(req, res) {
  await revokeOwnSession(req.user.user_id, req.sessionId);
  disconnectAuthSessions(req.user.user_id, req.sessionId);
  await recordAuditLogSafely({
    actor: req.user,
    action: AUDIT_ACTIONS.LOGGED_OUT,
    entityType: "AUTH_SESSION",
    entityId: req.user.user_id,
    entityReference: req.user.email,
    description: `${req.user.role} account ${req.user.email} signed out.`,
    metadata: { account_role: req.user.role, device: describeDevice(req.get('user-agent'), req.get('x-device-model')).name }
  });
  return res.json({
    message: "You have been signed out."
  });
}

export async function activeDevices(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return res.json({ sessions: await listActiveSessions(req.user.user_id, req.sessionId) });
}
export async function renameDevice(req, res) {
  const id = req.params.sessionId?.toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id || '')) return res.status(400).json({ message: 'Choose a valid device session.' });
  const rawName = req.body?.name;
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 60 || /[\u0000-\u001f\u007f]/.test(rawName)) return res.status(400).json({ message: 'Enter a device name between 1 and 60 characters.' });
  const session = await renameOwnSession(req.user.user_id, id, name);
  if (!session) return res.status(404).json({ message: 'This device session is no longer active.' });
  return res.json({ session });
}
export async function logoutAll(req, res) {
  const sessionCount = await revokeAllSessions(req.user.user_id);
  await recordAuditLogSafely({ actor: req.user, action: AUDIT_ACTIONS.DEVICE_SIGNED_OUT, entityType: 'AUTH_SESSION', entityId: req.user.user_id,
    description: 'Signed out of all devices.', metadata: { scope: 'All devices', session_count: sessionCount, account_role: req.user.role } });
  disconnectAuthSessions(req.user.user_id);
  return res.json({ message: 'Signed out of all devices, including this one.' });
}

export async function logoutDevice(req, res) {
  const id = req.params.sessionId?.toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id || '')) return res.status(400).json({ message: 'Choose a valid device session.' });
  if (id === req.sessionId) return res.status(400).json({ message: 'Use Sign Out in the account menu to sign out of this device.' });
  if (!await revokeOwnSession(req.user.user_id, id, { forgetBrowser: true, currentSessionId: req.sessionId })) return res.status(404).json({ message: 'This device session is no longer active.' });
  disconnectAuthSessions(req.user.user_id, id);
  await recordAuditLogSafely({ actor: req.user, action: AUDIT_ACTIONS.DEVICE_SIGNED_OUT, entityType: 'AUTH_SESSION', entityId: req.user.user_id,
    description: 'Signed out another device.', metadata: { scope: 'One other device', session_count: 1, device_session_id: id, account_role: req.user.role } });
  return res.json({ message: 'Device signed out.' });
}

export async function logoutOthers(req, res) {
  const ids = await revokeOtherSessions(req.user.user_id, req.sessionId);
  if (!ids) return res.status(401).json({ message: 'Please sign in again.' });
  ids.forEach(id => disconnectAuthSessions(req.user.user_id, id));
  if (ids.length) await recordAuditLogSafely({ actor: req.user, action: AUDIT_ACTIONS.DEVICE_SIGNED_OUT, entityType: 'AUTH_SESSION', entityId: req.user.user_id,
    description: 'Signed out all other devices.', metadata: { scope: 'All other devices', session_count: ids.length, account_role: req.user.role } });
  return res.json({ message: 'All other devices signed out. This device remains signed in.' });
}
