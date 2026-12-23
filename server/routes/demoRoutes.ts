import { Router } from 'express';
import {
  getDemoBusinessDashboard,
  listDemoBusinesses,
} from '../controllers/demoController.ts';

const router = Router();

router.get('/businesses', listDemoBusinesses);
router.get('/businesses/:demoKey', getDemoBusinessDashboard);

export default router;
