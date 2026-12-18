import { Router } from "express";

import {
  createParcelRegistrationSession,
  handleRegistrationParcelCheck,
  uploadParcelPhoto,
  handleRegistrationDraft
} from "../controllers/parcelRegistration.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { handleUploadError, parcelPhotoUpload, validateParcelPhotoContent } from "../middleware/upload.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.use(requireAuth);
router.route('/draft').all(requireRole('GUARD')).get(asyncHandler(handleRegistrationDraft)).put(asyncHandler(handleRegistrationDraft)).delete(asyncHandler(handleRegistrationDraft));

router.post(
  "/photos",
  requireRole("ADMIN", "GUARD"),
  parcelPhotoUpload.single("photo"),
  handleUploadError,
  validateParcelPhotoContent,
  asyncHandler(uploadParcelPhoto)
);

router.post("/sessions", requireRole("GUARD"), asyncHandler(createParcelRegistrationSession));
router.post("/parcel-check", requireRole("GUARD"), asyncHandler(handleRegistrationParcelCheck));

export default router;
