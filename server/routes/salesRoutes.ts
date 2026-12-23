import { Router } from 'express';
import {
  createSale,
  deleteSale,
  listSales,
  updateSale,
} from '../controllers/salesController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { loadOwnerBusiness, requireRole } from '../middleware/roleMiddleware.ts';

const router = Router();

router.use(requireAuth, requireRole('owner'), loadOwnerBusiness);
router.get('/', listSales);
router.post('/', createSale);
router.put('/:id', updateSale);
router.delete('/:id', deleteSale);

export default router;
