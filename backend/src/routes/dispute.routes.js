import { Router } from "express";

import {
  createDisputeMessageRecord,
  getIssueCollaborationStaff,
  joinIssueCollaborationRecord,
  inviteIssueCollaboratorRecord,
  declineIssueCollaborationRecord,
  assignIssueToSelfRecord,
  leaveIssueRecord,
  removeIssueHandlerRecord,
  cancelIssueInvitationRecord,
  getIssueInvitations,
  createDisputeRecord,
  createStaffIssueRecord,
  getStaffIssueParcels,
  getIssueReportResidents,
  getIssueReportRecipientPhoto,
  deleteResidentDisputeRecord,
  getDisputeEvidence,
  getDisputeHistoryRecords,
  getDisputeMessageRecords,
  getDisputeMessagePhoto,
  getIssueParticipantPhoto,
  markDisputeMessagesReadRecord,
  getDisputeRecord,
  getEligibleParcels,
  getIssueCouriers,
  getIssueTrackingCheck,
  getResidentIssueDraft,
  saveResidentIssueDraft,
  discardResidentIssueDraft,
  getResidentIssueDraftEvidence,
  getStaffIssueDraft,
  saveStaffIssueDraft,
  discardStaffIssueDraft,
  getStaffIssueDraftEvidence,
  listDisputeRecords,
  transitionDisputeRecord,
  updateAdminResolutionNotesRecord,
  updateGuardResponseRecord,
  updateResidentDisputeRecord
} from "../controllers/dispute.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import {
  disputeEvidenceUpload,
  disputeMessagePhotoUpload,
  handleUploadError,
  validateDisputeEvidenceContent
} from "../middleware/upload.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.use(['/draft', '/on-behalf/draft'], (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});
router.use(requireAuth);
router.use(requireRole("RESIDENT", "GUARD", "ADMIN"));

router.get("/eligible-parcels", requireRole("RESIDENT"), asyncHandler(getEligibleParcels));
router.get('/couriers', requireRole('RESIDENT', 'ADMIN', 'GUARD'), asyncHandler(getIssueCouriers));
router.get('/tracking-check', requireRole('RESIDENT', 'ADMIN', 'GUARD'), asyncHandler(getIssueTrackingCheck));
router.get('/report-recipients', requireRole('ADMIN', 'GUARD'), asyncHandler(getIssueReportResidents));
router.get('/report-recipients/:userId/photo', requireRole('ADMIN', 'GUARD'), asyncHandler(getIssueReportRecipientPhoto));
router.get('/collaboration-staff', requireRole('ADMIN', 'GUARD'), asyncHandler(getIssueCollaborationStaff));
router.get('/invitations', requireRole('ADMIN', 'GUARD'), asyncHandler(getIssueInvitations));
router.get('/on-behalf/draft', requireRole('ADMIN', 'GUARD'), asyncHandler(getStaffIssueDraft));
router.put('/on-behalf/draft', requireRole('ADMIN', 'GUARD'), disputeEvidenceUpload, handleUploadError,
  asyncHandler(validateDisputeEvidenceContent), asyncHandler(saveStaffIssueDraft));
router.delete('/on-behalf/draft', requireRole('ADMIN', 'GUARD'), asyncHandler(discardStaffIssueDraft));
router.get('/on-behalf/draft/evidence/:evidenceId', requireRole('ADMIN', 'GUARD'), asyncHandler(getStaffIssueDraftEvidence));
router.get('/on-behalf/eligible-parcels', requireRole('ADMIN', 'GUARD'), asyncHandler(getStaffIssueParcels));
router.post('/on-behalf', requireRole('ADMIN', 'GUARD'), disputeEvidenceUpload, handleUploadError,
  asyncHandler(validateDisputeEvidenceContent), asyncHandler(createStaffIssueRecord));
router.get('/draft', requireRole('RESIDENT'), asyncHandler(getResidentIssueDraft));
router.put('/draft', requireRole('RESIDENT'), disputeEvidenceUpload, handleUploadError,
  asyncHandler(validateDisputeEvidenceContent), asyncHandler(saveResidentIssueDraft));
router.delete('/draft', requireRole('RESIDENT'), asyncHandler(discardResidentIssueDraft));
router.get('/draft/evidence/:evidenceId', requireRole('RESIDENT'), asyncHandler(getResidentIssueDraftEvidence));
router.post(
  "/",
  requireRole("RESIDENT"),
  disputeEvidenceUpload,
  handleUploadError,
  asyncHandler(validateDisputeEvidenceContent),
  asyncHandler(createDisputeRecord)
);
router.get("/", asyncHandler(listDisputeRecords));
router.patch(
  "/:disputeId",
  requireRole("RESIDENT"),
  disputeEvidenceUpload,
  handleUploadError,
  asyncHandler(validateDisputeEvidenceContent),
  asyncHandler(updateResidentDisputeRecord)
);
router.delete(
  "/:disputeId",
  requireRole("RESIDENT"),
  asyncHandler(deleteResidentDisputeRecord)
);
router.get("/:disputeId/history", asyncHandler(getDisputeHistoryRecords));
router.post('/:disputeId/collaborators/join', requireRole('ADMIN', 'GUARD'), asyncHandler(joinIssueCollaborationRecord));
router.post('/:disputeId/collaborators', requireRole('ADMIN', 'GUARD'), asyncHandler(inviteIssueCollaboratorRecord));
router.post('/:disputeId/collaborators/decline', requireRole('ADMIN', 'GUARD'), asyncHandler(declineIssueCollaborationRecord));
router.post('/:disputeId/handlers/self', requireRole('ADMIN', 'GUARD'), asyncHandler(assignIssueToSelfRecord));
router.post('/:disputeId/handlers/leave', requireRole('ADMIN', 'GUARD'), asyncHandler(leaveIssueRecord));
router.post('/:disputeId/handlers/:userId/remove', requireRole('ADMIN'), asyncHandler(removeIssueHandlerRecord));
router.post('/:disputeId/collaborators/:userId/cancel', requireRole('ADMIN', 'GUARD'), asyncHandler(cancelIssueInvitationRecord));
router.get("/:disputeId/messages", asyncHandler(getDisputeMessageRecords));
router.post('/:disputeId/messages/read', requireRole('ADMIN', 'GUARD', 'RESIDENT'), asyncHandler(markDisputeMessagesReadRecord));
router.post("/:disputeId/messages", disputeMessagePhotoUpload, handleUploadError,
  asyncHandler(validateDisputeEvidenceContent), asyncHandler(createDisputeMessageRecord));
router.get('/:disputeId/messages/:messageId/photo', asyncHandler(getDisputeMessagePhoto));
router.get('/:disputeId/messages/:messageId/photo/:position', asyncHandler(getDisputeMessagePhoto));
router.get('/:disputeId/participants/:userId/photo', requireRole('ADMIN', 'GUARD'), asyncHandler(getIssueParticipantPhoto));
router.get("/:disputeId/evidence/:evidenceId", asyncHandler(getDisputeEvidence));
router.get("/:disputeId", asyncHandler(getDisputeRecord));
router.patch(
  "/:disputeId/transition",
  requireRole("GUARD", "ADMIN"),
  asyncHandler(transitionDisputeRecord)
);
router.patch(
  "/:disputeId/guard-response",
  requireRole("GUARD"),
  asyncHandler(updateGuardResponseRecord)
);
router.patch(
  "/:disputeId/admin-resolution-notes",
  requireRole("ADMIN"),
  asyncHandler(updateAdminResolutionNotesRecord)
);

export default router;
