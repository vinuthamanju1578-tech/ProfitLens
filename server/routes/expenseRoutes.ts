import { Router } from 'express';
import {
  createExpense,
  deleteExpense,
  listExpenses,
  updateExpense,
} from '../controllers/expenseController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { loadOwnerBusiness, requireRole } from '../middleware/roleMiddleware.ts';

const router = Router();

router.use(requireAuth, requireRole('owner'), loadOwnerBusiness);
router.get('/', listExpenses);
router.post('/', createExpense);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);

export default router;
