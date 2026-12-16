import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { readCondominiumInformation, saveCondominiumInformation } from '../services/condominiumInformation.service.js';

const router = Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
// Login help needs only these intentionally public contact fields, never staff metadata.
router.get('/', asyncHandler(async (req, res) => {
  const { name, management_email } = await readCondominiumInformation();
  res.json({ information: { name, management_email } });
}));
router.get('/settings', requireAuth, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  res.json({ information: await readCondominiumInformation() });
}));
router.put('/', requireAuth, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const result = await saveCondominiumInformation(req.user, req.body);
  res.status(result.status || 200).json(result.error ? { message: result.error, fieldErrors: result.fieldErrors } : result);
}));
export default router;
