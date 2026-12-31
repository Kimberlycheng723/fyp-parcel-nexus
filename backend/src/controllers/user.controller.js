import {
  createManagedUser,
  getAllowedManagedRoles,
  getManagedUserById,
  getManagedUserDeactivationIssues,
  getManagedUserPhoto,
  listManagedUsers,
  cancelManagedEmailChange,
  resendManagedActivationEmail,
  resendManagedEmailChange,
  updateManagedUser,
  updateManagedUserStatus
} from "../services/user.service.js";

function validationResponse(error) {
  const responses = {
    ROLE_REQUIRED: [400, "Role is required."],
    INVALID_ROLE: [400, "Role is invalid for user management."],
    FORBIDDEN_ROLE: [403, "You do not have permission to manage this role."],
    EMAIL_REQUIRED: [400, "Email is required."],
    INVALID_EMAIL: [400, "Email format is invalid."],
    PRIVATE_SETUP_TEST_ALIAS_REQUIRED: [400, "Private setup requires a Gmail +alias of the configured test inbox."],
    PHONE_REQUIRED: [400, "Phone number is required."],
    INVALID_PHONE: [400, "Enter a valid phone number for the selected country."],
    ACCOUNT_CHANGED: [409, "This account changed. Refresh the Accounts page and try again."],
    ACCOUNT_EDIT_DEACTIVATED: [409, "Reactivate this account before editing its details."],
    NAME_REQUIRED: [400, "Full name is required for this role."],
    UNIT_REQUIRED: [400, "Unit code is required for resident accounts."],
    RESIDENT_UNIT_LOCKED: [409, "The unit number can no longer be changed after activation."],
    EMAIL_ALREADY_EXISTS: [409, "Email is already used by another account."],
    UNIT_ALREADY_HAS_RESIDENT: [409, "This unit already has an active or pending resident account. Deactivate it before creating or activating another account."],
    UNIQUE_CONSTRAINT_FAILED: [409, "A unique account rule was violated. Please check email and unit information."],
    INVALID_STATUS: [400, "Status must be ACTIVE or DEACTIVATED."],
    INVALID_SORT: [400, "Sort by name or date created for staff, or unit or date created for residents, in ascending or descending order."],
    CANNOT_UPDATE_SELF_STATUS: [400, "You cannot deactivate or reactivate your own account."],
    ISSUE_HANDOVER_REQUIRED: [409, 'Hand over the active issues before deactivating this account.'],
    USER_NOT_PENDING_ACTIVATION: [400, "Activation email can only be resent for pending activation accounts."],
    EMAIL_CHANGE_DEACTIVATED: [409, "Reactivate this account before changing its email address."],
    NO_PENDING_EMAIL_CHANGE: [404, "This account has no pending email change."],
    FORBIDDEN: [403, "You do not have permission to access this user account."],
    USER_NOT_FOUND: [404, "User account was not found."],
    PROFILE_PHOTO_NOT_FOUND: [404, "No profile photo."]
  };

  const [status, message] = responses[error] || [500, "Unable to complete user management request."];
  return { status, body: { message, code: error } };
}

function ensureUserManager(req, res) {
  const allowedRoles = getAllowedManagedRoles(req.user.role);

  if (allowedRoles.length === 0) {
    res.status(403).json({
      message: "You do not have permission to access user management."
    });
    return false;
  }

  return true;
}

function isValidUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function ensureValidUserId(req, res) {
  if (!isValidUuid(req.params.userId)) {
    res.status(400).json({
      message: "User ID format is invalid."
    });
    return false;
  }

  return true;
}

export async function createUser(req, res) {
  if (!ensureUserManager(req, res)) {
    return;
  }

  const result = await createManagedUser({
    requester: req.user,
    input: req.body
  });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  if (result.privateSetupLink) res.set("Cache-Control", "no-store");
  return res.status(201).json(result);
}

export async function listUsers(req, res) {
  if (!ensureUserManager(req, res)) {
    return;
  }

  const result = await listManagedUsers({
    requester: req.user,
    filters: req.query
  });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getUser(req, res) {
  if (!ensureUserManager(req, res)) {
    return;
  }

  if (!ensureValidUserId(req, res)) {
    return;
  }

  const result = await getManagedUserById({
    requester: req.user,
    userId: req.params.userId
  });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getUserPhoto(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!ensureUserManager(req, res) || !ensureValidUserId(req, res)) return;
  const result = await getManagedUserPhoto({ requester: req.user, userId: req.params.userId });
  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.type(result.photo.type).send(result.photo.buffer);
}

export async function updateUser(req, res) {
  if (!ensureUserManager(req, res)) {
    return;
  }

  if (!ensureValidUserId(req, res)) {
    return;
  }

  const result = await updateManagedUser({
    requester: req.user,
    userId: req.params.userId,
    updates: req.body
  });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export async function getUserDeactivationIssues(req, res) {
  if (!ensureUserManager(req, res) || !ensureValidUserId(req, res)) return;
  const result = await getManagedUserDeactivationIssues({ requester: req.user, userId: req.params.userId });
  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }
  return res.json(result);
}

export async function updateUserStatus(req, res) {
  if (!ensureUserManager(req, res)) {
    return;
  }

  if (!ensureValidUserId(req, res)) {
    return;
  }

  const result = await updateManagedUserStatus({
    requester: req.user,
    userId: req.params.userId,
    status: req.body.status
  });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json({ ...response.body, ...(result.issues && { issues: result.issues }) });
  }

  return res.json(result);
}

export async function resendActivationEmail(req, res) {
  if (!ensureUserManager(req, res)) {
    return;
  }

  if (!ensureValidUserId(req, res)) {
    return;
  }

  const result = await resendManagedActivationEmail({
    requester: req.user,
    userId: req.params.userId
  });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

async function handleEmailChangeAction(req, res, action) {
  if (!ensureUserManager(req, res) || !ensureValidUserId(req, res)) {
    return;
  }

  const result = await action({ requester: req.user, userId: req.params.userId });

  if (result.error) {
    const response = validationResponse(result.error);
    return res.status(response.status).json(response.body);
  }

  return res.json(result);
}

export function resendEmailChange(req, res) {
  return handleEmailChangeAction(req, res, resendManagedEmailChange);
}

export function cancelEmailChange(req, res) {
  return handleEmailChangeAction(req, res, cancelManagedEmailChange);
}
