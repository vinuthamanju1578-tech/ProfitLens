import { Router } from 'express';
import {
  createProduct,
  deleteProduct,
  listProducts,
  updateProduct,
} from '../controllers/productController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { loadOwnerBusiness, requireRole } from '../middleware/roleMiddleware.ts';

const router = Router();

router.use(requireAuth, requireRole('owner'), loadOwnerBusiness);
router.get('/', listProducts);
router.post('/', createProduct);
router.put('/:id', updateProduct);
router.delete('/:id', deleteProduct);

export default router;
