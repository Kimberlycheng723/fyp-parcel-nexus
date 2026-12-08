import { Router } from "express";

import { exportAuditLogs, getAuditLogs } from "../controllers/audit.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { recordDataExport } from '../services/dataExportAudit.service.js';

const router = Router();

router.use(requireAuth);
router.post('/data-export', requireRole('SUPER_ADMIN', 'ADMIN', 'GUARD'), asyncHandler(async (req, res) => {
  const result = await recordDataExport(req.user, req.body);
  if (result.status === 204) return res.status(204).end();
  return res.status(result.status).json({ message: result.message });
}));
router.get("/export", requireRole('SUPER_ADMIN', "ADMIN"), asyncHandler(exportAuditLogs));
router.get("/", requireRole('SUPER_ADMIN', "ADMIN", "GUARD"), asyncHandler(getAuditLogs));

export default router;
