import { Router } from "express";

import {
  createCollection,
  cancelCollection,
  verifyCollection
} from "../controllers/parcelCollection.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { activeVerifications, verificationDetails, verifyBarcode, uploadPhoto, collectionPhoto,
  confirmVerification, cancelVerification, guardScanParcel, requestAddition, respondAddition, removeParcel } from "../controllers/collectionVerification.controller.js";
import { collectionPhotoUpload, collectionUploadError, createCollectionVerificationLimiter } from "../middleware/collectionVerification.middleware.js";

const router = Router();

const limitVerification = createCollectionVerificationLimiter();

router.post('/resident/collections/:collectionId/cancel', requireAuth, requireRole('RESIDENT'), asyncHandler(cancelCollection));

router.post(
  "/resident/collections",
  requireAuth,
  requireRole("RESIDENT"),
  asyncHandler(createCollection)
);
router.post(
  "/guard/collections/verify",
  requireAuth,
  requireRole("GUARD"),
  limitVerification,
  asyncHandler(verifyCollection)
);

router.get("/resident/collection-verifications/active", requireAuth, requireRole("RESIDENT"), asyncHandler(activeVerifications));
router.get("/guard/collection-verifications/active", requireAuth, requireRole("GUARD"), asyncHandler(activeVerifications));
router.post('/collection-verifications/:sessionId/scan', requireAuth, requireRole('GUARD'), limitVerification, asyncHandler(guardScanParcel));
router.post('/collection-verifications/:sessionId/additions', requireAuth, requireRole('GUARD'), limitVerification, asyncHandler(requestAddition));
router.post('/collection-verifications/:sessionId/additions/:requestId', requireAuth, requireRole('RESIDENT'), limitVerification, asyncHandler(respondAddition));
router.delete('/collection-verifications/:sessionId/parcels/:parcelId', requireAuth, requireRole('RESIDENT'), limitVerification, asyncHandler(removeParcel));
router.get("/collection-verifications/:sessionId", requireAuth, requireRole("RESIDENT", "GUARD", "ADMIN"), asyncHandler(verificationDetails));
router.post("/collection-verifications/:sessionId/parcels/:parcelId/barcode", requireAuth, requireRole("RESIDENT"), limitVerification, asyncHandler(verifyBarcode));
router.put("/collection-verifications/:sessionId/parcels/:parcelId/photo", requireAuth, requireRole("RESIDENT"), limitVerification,
  collectionPhotoUpload, collectionUploadError, asyncHandler(uploadPhoto));
router.get("/collection-verifications/:sessionId/parcels/:parcelId/photo", requireAuth, requireRole("RESIDENT", "GUARD", "ADMIN"), asyncHandler(collectionPhoto));
router.post("/collection-verifications/:sessionId/confirm", requireAuth, requireRole("RESIDENT"), limitVerification, asyncHandler(confirmVerification));
router.post("/collection-verifications/:sessionId/cancel", requireAuth, requireRole("RESIDENT"), limitVerification, asyncHandler(cancelVerification));

export default router;
