import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { readCollectionPolicy, saveCollectionPolicy } from '../services/collectionPolicy.service.js';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));
router.get('/', asyncHandler(async (req, res) => res.json({ policy: await readCollectionPolicy() })));
router.put('/', asyncHandler(async (req, res) => {
  const result = await saveCollectionPolicy(req.user, req.body);
  res.status(result.status || 200).json(result.error ? { message: result.error } : result);
}));
export default router;
