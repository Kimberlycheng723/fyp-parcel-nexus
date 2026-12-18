import { Router } from "express";

import {
  changePassword,
  confirmOwnEmailChange,
  getProfile,
  requestOwnEmailChange,
  requestOwnPasswordReset,
  updateOwnProfile
} from "../controllers/profile.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { createEmailChangeLimiter } from "../middleware/emailChange.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { uploadProfilePhoto, saveProfilePhoto, getProfilePhoto, getStaffProfilePhoto, removeProfilePhoto } from '../controllers/profilePhoto.controller.js';
import { requireRole } from '../middleware/role.middleware.js';

const router = Router();

router.post("/email-change/confirm", asyncHandler(confirmOwnEmailChange));

router.use(requireAuth);

router.get("/", asyncHandler(getProfile));
router.put("/", asyncHandler(updateOwnProfile));
router.get('/photo', asyncHandler(getProfilePhoto));
router.get('/staff/:userId/photo', requireRole('ADMIN', 'GUARD'), asyncHandler(getStaffProfilePhoto));
router.put('/photo', uploadProfilePhoto, asyncHandler(saveProfilePhoto));
router.delete('/photo', asyncHandler(removeProfilePhoto));
router.post("/email-change/request", createEmailChangeLimiter(), asyncHandler(requestOwnEmailChange));
router.post("/change-password", asyncHandler(changePassword));
router.post('/password-reset/request', asyncHandler(requestOwnPasswordReset));

export default router;
