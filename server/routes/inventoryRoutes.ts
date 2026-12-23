import { Router } from 'express';
import {
  listInventoryTransactions,
  recordStockMovement,
} from '../controllers/inventoryController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { loadOwnerBusiness, requireRole } from '../middleware/roleMiddleware.ts';

const router = Router();

router.use(requireAuth, requireRole('owner'), loadOwnerBusiness);
router.get('/transactions', listInventoryTransactions);
router.post('/movement', recordStockMovement);

export default router;
