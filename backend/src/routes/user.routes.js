import { Router } from "express";

import {
  cancelEmailChange,
  createUser,
  getUser,
  getUserDeactivationIssues,
  getUserPhoto,
  listUsers,
  resendActivationEmail,
  resendEmailChange,
  updateUser,
  updateUserStatus
} from "../controllers/user.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.use(requireAuth);

router.post("/", asyncHandler(createUser));
router.get("/", asyncHandler(listUsers));
router.get('/:userId/photo', asyncHandler(getUserPhoto));
router.get('/:userId/deactivation-issues', asyncHandler(getUserDeactivationIssues));
router.get("/:userId", asyncHandler(getUser));
router.put("/:userId", asyncHandler(updateUser));
router.patch("/:userId/status", asyncHandler(updateUserStatus));
router.post("/:userId/resend-activation", asyncHandler(resendActivationEmail));
router.post("/:userId/email-change/resend", asyncHandler(resendEmailChange));
router.delete("/:userId/email-change", asyncHandler(cancelEmailChange));

export default router;
