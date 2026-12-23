import { Router } from 'express';
import { getBusinessProfile, upsertBusinessProfile } from '../controllers/businessController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { requireRole } from '../middleware/roleMiddleware.ts';

const router = Router();

router.use(requireAuth, requireRole('owner'));
router.get('/profile', getBusinessProfile);
router.put('/profile', upsertBusinessProfile);

export default router;
