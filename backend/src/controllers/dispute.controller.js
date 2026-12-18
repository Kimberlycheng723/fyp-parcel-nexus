import path from "node:path";
import { discardIssueDraft, getIssueDraft, getIssueDraftEvidence, saveIssueDraft } from '../services/issueDraft.service.js';

import {
  createDisputeMessage,
  listIssueCollaborationStaff,
  joinIssueCollaboration,
  inviteIssueCollaborator,
  declineIssueCollaboration,
  assignIssueToSelf,
  leaveIssue,
  removeIssueHandler,
  cancelIssueInvitation,
  createDispute,
  createStaffIssue,
  listStaffIssueParcels,
  listIssueReportResidents,
  getIssueReportResidentPhoto,
  deleteResidentDispute,
  getDispute,
  getDisputeEvidenceFile,
  getDisputeMessagePhotoFile,
  getDisputeParticipantPhoto,
  getDisputeHistory,
  listDisputes,
  listDisputeMessages,
  markDisputeMessagesRead,
  listEligibleDisputeParcels,
  listIssueCouriers,
  checkIssueTrackingNumber,
  transitionDispute,
  updateAdminResolutionNotes,
  updateGuardResponse,
  updateResidentDispute
} from "../services/dispute.service.js";
import {
  DISPUTE_UPLOAD_DIR,
  removeUploadedFiles
} from "../middleware/upload.middleware.js";

const ERROR_RESPONSES = Object.freeze({
  INVALID_RESOLUTION_RESPONSE: [400, 'Explain how this issue was resolved using 1 to 2000 characters.'],
  INVALID_CLOSURE_OUTCOME: [400, 'Enter a closure outcome using 1 to 200 characters.'],
  INVALID_MENTIONS: [400, 'Mention up to 10 active Admins or Guards in a staff-only message. You cannot mention yourself.'],
  COLLABORATION_NOT_INVITED: [403, 'You do not have a pending invitation to this handling team.'],
  COLLABORATION_ALREADY_INVITED: [409, 'This staff member is already handling the issue.'],
  INVITATIONS_REMOVED: [410, 'Handler invitations are no longer used. Handlers are added immediately.'],
  INVALID_REVIEW_HANDLER: [400, 'Assign review to yourself or select an active Guard. Admin investigation must be assigned to the Admin starting it.'],
  INVALID_COLLABORATOR: [400, 'Choose another active Admin or Guard.'],
  INVITE_ROLE_FORBIDDEN: [403, 'Guards can add other Guards. Mention an Admin for advice or escalate the issue for intervention.'],
  INVITATION_CANCEL_FORBIDDEN: [403, 'Only the person who sent this invitation can cancel it.'],
  ISSUE_HANDLER_LIMIT: [409, 'All 5 handler slots are occupied. A handler must leave before another person can be added.'],
  HANDLER_NOT_FOUND: [409, 'This staff member is no longer handling the issue.'],
  INVALID_HANDLER_REASON: [400, 'The optional reason must be text of up to 1000 characters.'],
  INVALID_INVESTIGATION_SUCCESSOR: [409, 'Choose another active admin to take over the investigation before leaving.'],
  INVALID_HANDOVER_SUCCESSOR: [409, 'Choose another active guard or admin to take over the issue before leaving.'],
  HANDOVER_NOT_REQUIRED: [409, 'Another handler is already assigned. Refresh the issue before leaving.'],
  ISSUE_NOT_UNDER_REVIEW: [409, 'Start review before adding handlers.'],
  ISSUE_SELF_ASSIGN_REVIEW_ONLY: [409, 'You can assign yourself to issues in review. Admins can also join investigations.'],
  ISSUE_ALREADY_HAS_HANDLER: [409, 'This issue already has a handler. Ask an assigned handler or admin to add you.'],
  INVALID_REPORT_RESIDENT: [400, 'Select a valid resident.'],
  REPORT_RESIDENT_NOT_FOUND: [404, 'The selected resident must be active and assigned to an existing unit.'],
  INVALID_DRAFT_PAYLOAD: [400, 'Draft fields must be valid: use a summary up to 60 characters, parcel search/tracking/courier text up to 120 characters, a description up to 4000 characters, a valid courier selection, and a valid delivery date or blank.'],
  INVALID_DRAFT_VERSION: [400, 'Draft version must be a non-negative integer. Reload your draft and try again.'],
  DRAFT_VERSION_CONFLICT: [409, 'Your draft changed in another tab or was discarded or submitted. Reload the latest draft before continuing.'],
  FORBIDDEN: [403, "You do not have permission to access Issue Management."],
  INVALID_PARCEL_ID: [400, "Parcel ID format is invalid."],
  PARCEL_ID_REQUIRED: [400, "Select one of your registered parcels for this issue type."],
  PARCEL_LINK_NOT_ALLOWED: [400, "Parcel not in system cannot be linked to a registered parcel."],
  PARCEL_NOT_FOUND: [404, "The selected parcel is not available for your unit. Choose a Pending or Collected parcel."],
  REPORTED_TRACKING_REQUIRED: [400, "Enter a tracking number when reporting without a registered parcel."],
  INVALID_REPORTED_COURIER: [400, 'Select an active courier from the list, or choose Other.'],
  REPORTED_COURIER_NAME_REQUIRED: [400, 'Enter the courier name when choosing Other.'],
  DELIVERY_DATE_REQUIRED: [400, 'Delivery date is required.'],
  ISSUE_DELIVERY_DETAILS_REQUIRED: [400, 'Tracking number, courier, and delivery date are required.'],
  INVALID_SUMMARY: [400, 'Short summary is required and must be at most 60 characters.'],
  INVALID_OTHER_DESCRIPTION: [400, 'Description is required and must be at most 1000 characters for Other issues.'],
  PARCEL_ALREADY_REGISTERED: [409, 'This tracking number is already registered in the system. If you\u2019re experiencing an issue with this parcel, please select a different issue type.'],
  INVALID_TRACKING_LOOKUP: [400, 'Enter a tracking number of up to 120 characters.'],
  INVALID_DISPUTE_ID: [400, "Issue ID format is invalid."],
  DISPUTE_NOT_FOUND: [404, "Issue was not found."],
  INVALID_EVIDENCE_ID: [400, "Evidence ID format is invalid."],
  EVIDENCE_NOT_FOUND: [404, "Issue evidence was not found."],
  INVALID_ISSUE_TYPE: [400, "Issue type is invalid."],
  ISSUE_CATEGORY_CHANGE_NOT_ALLOWED: [400, "You cannot change this issue to the selected category."],
  INVALID_REPORTED_PARCEL: [400, 'Tracking number and courier must be text of up to 120 characters. Enter a valid delivery date or leave it blank.'],
  INVALID_DESCRIPTION: [400, "Description is required and must be at most 4000 characters."],
  EVIDENCE_LIMIT: [400, "An issue can include a maximum of 3 evidence images."],
  INVALID_EVIDENCE_SELECTION: [400, "The selected evidence files are invalid."],
  DISPUTE_NOT_OPEN: [409, "Only a submitted issue can be edited or deleted."],
  INVALID_MESSAGE: [400, "Enter a message of up to 2000 characters or attach a photo."],
  MESSAGE_PHOTO_NOT_FOUND: [404, "Message photo was not found."],
  REPORT_RECIPIENT_PHOTO_NOT_FOUND: [404, "No profile photo."],
  INVALID_MESSAGE_SELECTION: [400, 'Select up to 100 resident messages from this issue.'],
  CONVERSATION_READ_ONLY: [409, "The conversation is read-only because this issue is closed."],
  ISSUE_REVIEW_REQUIRED_TO_REPLY: [409, 'Start the review before replying to the resident.'],
  ISSUE_HANDLER_REQUIRED_TO_REPLY: [403, 'Guards must be assigned to this issue to reply to the resident.'],
  INVALID_ASSIGNMENT_FILTER: [400, "Assignment filter is invalid."],
  INVALID_ISSUE_AGE_FILTER: [400, "Issue age filter is invalid."],
  INVALID_SORT: [400, "Issue sort option is invalid."],
  INVALID_DATE_RANGE: [400, "Choose a valid issue date range of up to 366 days."],
  INVALID_STATUS: [400, "Issue status is invalid."],
  INVALID_TRANSITION: [409, "This issue status transition is not allowed for your role."],
  NOT_ASSIGNED_HANDLER: [403, 'Only a current handler or an Admin can add staff or change the issue status.'],
  ADMIN_NOTES_FORBIDDEN: [403, "Guards cannot update Admin resolution notes."],
  GUARD_RESPONSE_FORBIDDEN: [403, "Admins cannot update the Guard response."],
  GUARD_RESPONSE_REQUIRED: [400, "Guard response is required."],
  ADMIN_NOTES_REQUIRED: [400, "Admin resolution notes are required."],
  RESPONSE_UPDATE_NOT_ALLOWED: [403, "Guard response can only be updated by the assigned Guard during review."],
  NOTES_UPDATE_NOT_ALLOWED: [403, "Admin notes can only be updated by the responsible Admin." ]
});

function sendResult(res, result, successStatus = 200) {
  if (result.error) {
    const [status, message] = ERROR_RESPONSES[result.error] || [500, "Unable to complete issue request."];
    return res.status(status).json({ message,
      ...(result.error === 'DRAFT_VERSION_CONFLICT' ? { code: 'DRAFT_CONFLICT' } : result.error === 'PARCEL_ALREADY_REGISTERED' ? { code: result.error } : {}),
      ...(result.version !== undefined ? { version: result.version } : {}),
      ...(result.draft_version !== undefined ? { draft_version: result.draft_version } : {})
    });
  }

  return res.status(successStatus).json(result);
}

export async function getResidentIssueDraft(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await getIssueDraft({ requester: req.user }));
}

export async function getStaffIssueDraft(req, res) {
  return sendResult(res, await getIssueDraft({ requester: req.user, staff: true }));
}

export async function saveStaffIssueDraft(req, res) {
  return sendResult(res, await saveIssueDraft({ requester: req.user, input: req.body, files: req.files || [], staff: true }));
}

export async function discardStaffIssueDraft(req, res) {
  return sendResult(res, await discardIssueDraft({ requester: req.user, input: req.body, staff: true }));
}

export async function getStaffIssueDraftEvidence(req, res, next) {
  return sendDraftEvidence(req, res, next, true);
}

export async function saveResidentIssueDraft(req, res) {
  return sendResult(res, await saveIssueDraft({ requester: req.user, input: req.body, files: req.files || [] }));
}

export async function discardResidentIssueDraft(req, res) {
  return sendResult(res, await discardIssueDraft({ requester: req.user, input: req.body }));
}

export async function getResidentIssueDraftEvidence(req, res, next) {
  return sendDraftEvidence(req, res, next, false);
}

async function sendDraftEvidence(req, res, next, staff) {
  const result = await getIssueDraftEvidence({ requester: req.user, evidenceId: req.params.evidenceId, staff });
  if (result.error) return sendResult(res, result);
  const file = result.evidence;
  if (path.basename(file.stored_filename) !== file.stored_filename) return sendResult(res, { error: 'EVIDENCE_NOT_FOUND' });
  res.setHeader('Cache-Control', 'private, no-store');
  res.type(file.mime_type);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.original_filename)}"`);
  return res.sendFile(file.stored_filename, { root: DISPUTE_UPLOAD_DIR }, error => {
    if (error && !res.headersSent) next(error);
  });
}

export async function getEligibleParcels(req, res) {
  return sendResult(res, await listEligibleDisputeParcels({
    requester: req.user,
    filters: req.query
  }));
}

export async function getIssueCouriers(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await listIssueCouriers({ requester: req.user }));
}

export async function getIssueTrackingCheck(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await checkIssueTrackingNumber({ requester: req.user, trackingNumber: req.query.tracking_number }));
}

export async function createDisputeRecord(req, res) {
  const files = Array.isArray(req.files) ? req.files : [];

  try {
    const result = await createDispute({
      requester: req.user,
      input: req.body,
      files
    });

    if (result.error) {
      await removeUploadedFiles(files);
    }

    return sendResult(res, result, 201);
  } catch (error) {
    await removeUploadedFiles(files);
    throw error;
  }
}

export async function getIssueReportResidents(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await listIssueReportResidents({ requester: req.user, filters: req.query }));
}

export async function getIssueReportRecipientPhoto(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await getIssueReportResidentPhoto({ requester: req.user, userId: req.params.userId });
  if (result.error) return sendResult(res, result);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.type(result.photo.profile_photo_type).send(result.photo.profile_photo);
}

export async function getStaffIssueParcels(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await listStaffIssueParcels({ requester: req.user, filters: req.query }));
}

export async function createStaffIssueRecord(req, res) {
  const files = Array.isArray(req.files) ? req.files : [];
  try {
    const result = await createStaffIssue({ requester: req.user, input: req.body, files });
    if (result.error) await removeUploadedFiles(files);
    return sendResult(res, result, 201);
  } catch (error) { await removeUploadedFiles(files); throw error; }
}

export async function updateResidentDisputeRecord(req, res) {
  const files = Array.isArray(req.files) ? req.files : [];

  try {
    const result = await updateResidentDispute({
      requester: req.user,
      disputeId: req.params.disputeId,
      input: req.body,
      files
    });

    if (result.error) {
      await removeUploadedFiles(files);
      return sendResult(res, result);
    }

    const removedFiles = (result.removed_evidence_filenames || []).map((filename) => ({
      path: path.join(DISPUTE_UPLOAD_DIR, path.basename(filename))
    }));
    await removeUploadedFiles(removedFiles);
    const { removed_evidence_filenames: ignored, ...response } = result;
    return sendResult(res, response);
  } catch (error) {
    await removeUploadedFiles(files);
    throw error;
  }
}

export async function deleteResidentDisputeRecord(req, res) {
  return sendResult(res, await deleteResidentDispute({
    requester: req.user,
    disputeId: req.params.disputeId
  }));
}

export async function listDisputeRecords(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await listDisputes({
    requester: req.user,
    filters: req.query
  }));
}

export async function getDisputeRecord(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await getDispute({
    requester: req.user,
    disputeId: req.params.disputeId
  }));
}

export async function getDisputeHistoryRecords(req, res) {
  return sendResult(res, await getDisputeHistory({
    requester: req.user,
    disputeId: req.params.disputeId
  }));
}

export async function getDisputeMessageRecords(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await listDisputeMessages({
    requester: req.user,
    disputeId: req.params.disputeId,
    filters: req.query
  }));
}

export async function markDisputeMessagesReadRecord(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await markDisputeMessagesRead({ requester: req.user, disputeId: req.params.disputeId, messageIds: req.body.message_ids, scope: req.body.scope }));
}

export async function createDisputeMessageRecord(req, res) {
  const files = req.files || [];
  const body = req.body || {};
  let internal = body.internal ?? false;
  let mentionUserIds = body.mention_user_ids ?? [];
  if (req.is('multipart/form-data')) {
    if (internal === 'true') internal = true;
    if (internal === 'false') internal = false;
    try { if (typeof mentionUserIds === 'string') mentionUserIds = JSON.parse(mentionUserIds); }
    catch { mentionUserIds = null; }
  }
  let result;
  try {
    result = await createDisputeMessage({
      requester: req.user, disputeId: req.params.disputeId, message: body.message,
      internal, mentionUserIds, photos: files
    });
  } finally {
    if (!result || result.error) await removeUploadedFiles(files);
  }
  return sendResult(res, result, 201);
}

export async function getIssueParticipantPhoto(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await getDisputeParticipantPhoto({ requester: req.user, disputeId: req.params.disputeId, userId: req.params.userId });
  if (result.error) return sendResult(res, result);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.type(result.photo.profile_photo_type).send(result.photo.profile_photo);
}

export async function getDisputeMessagePhoto(req, res, next) {
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await getDisputeMessagePhotoFile({
    requester: req.user, disputeId: req.params.disputeId, messageId: req.params.messageId,
    position: Number(req.params.position ?? 1)
  });
  if (result.error) return sendResult(res, result);
  const { photo_filename: filename, photo_mime_type: mime } = result.photo;
  if (!/^\d+-[0-9a-f-]{36}\.(jpg|png|webp)$/.test(filename) || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    return sendResult(res, { error: 'MESSAGE_PHOTO_NOT_FOUND' });
  }
  res.type(mime);
  return res.sendFile(filename, { root: DISPUTE_UPLOAD_DIR }, error => {
    if (error && !res.headersSent) {
      if (error.code === 'ENOENT') return sendResult(res, { error: 'MESSAGE_PHOTO_NOT_FOUND' });
      next(error);
    }
  });
}

export async function getIssueCollaborationStaff(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, await listIssueCollaborationStaff({ requester: req.user, filters: req.query }));
}

export async function joinIssueCollaborationRecord(req, res) {
  return sendResult(res, await joinIssueCollaboration({ requester: req.user, disputeId: req.params.disputeId }));
}

export async function inviteIssueCollaboratorRecord(req, res) {
  return sendResult(res, await inviteIssueCollaborator({ requester: req.user, disputeId: req.params.disputeId, userId: req.body.user_id }), 201);
}

export async function declineIssueCollaborationRecord(req, res) {
  return sendResult(res, await declineIssueCollaboration({ requester: req.user, disputeId: req.params.disputeId, reason: req.body.reason }));
}

export async function assignIssueToSelfRecord(req, res) {
  return sendResult(res, await assignIssueToSelf({ requester: req.user, disputeId: req.params.disputeId }));
}

export async function leaveIssueRecord(req, res) {
  return sendResult(res, await leaveIssue({ requester: req.user, disputeId: req.params.disputeId, reason: req.body.reason, successorId: req.body.successor_user_id }));
}

export async function removeIssueHandlerRecord(req, res) {
  return sendResult(res, await removeIssueHandler({ requester: req.user, disputeId: req.params.disputeId, userId: req.params.userId, reason: req.body.reason }));
}

export async function cancelIssueInvitationRecord(req, res) {
  return sendResult(res, await cancelIssueInvitation({ requester: req.user, disputeId: req.params.disputeId, userId: req.params.userId, reason: req.body.reason }));
}

export async function getIssueInvitations(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  return sendResult(res, { disputes: [], pagination: { page: 1, limit: 20, total: 0, total_pages: 0 } });
}

export async function getDisputeEvidence(req, res, next) {
  const result = await getDisputeEvidenceFile({
    requester: req.user,
    disputeId: req.params.disputeId,
    evidenceId: req.params.evidenceId
  });

  if (result.error) {
    return sendResult(res, result);
  }

  const storedFilename = result.evidence.stored_filename;
  if (path.basename(storedFilename) !== storedFilename) {
    return res.status(404).json({ message: "Issue evidence was not found." });
  }

  res.type(result.evidence.mime_type);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(result.evidence.original_filename)}"`);
  return res.sendFile(storedFilename, { root: DISPUTE_UPLOAD_DIR }, (error) => {
    if (error && !res.headersSent) {
      next(error);
    }
  });
}

export async function transitionDisputeRecord(req, res) {
  return sendResult(res, await transitionDispute({
    requester: req.user,
    disputeId: req.params.disputeId,
    input: req.body
  }));
}

export async function updateGuardResponseRecord(req, res) {
  return sendResult(res, await updateGuardResponse({
    requester: req.user,
    disputeId: req.params.disputeId,
    response: req.body.guard_response
  }));
}

export async function updateAdminResolutionNotesRecord(req, res) {
  return sendResult(res, await updateAdminResolutionNotes({
    requester: req.user,
    disputeId: req.params.disputeId,
    notes: req.body.admin_resolution_notes
  }));
}
