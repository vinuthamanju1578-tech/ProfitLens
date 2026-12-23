import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  forgotPassword,
  getCurrentSession,
  loginOwner,
  loginPublic,
  logoutSession,
  registerOwner,
  registerPublic,
  resetPassword,
  verifyResetToken,
} from '../controllers/authController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait a few minutes and try again.' },
});

router.post('/public/register', authLimiter, registerPublic);
router.post('/public/login', authLimiter, loginPublic);
router.post('/owner/register', authLimiter, registerOwner);
router.post('/owner/login', authLimiter, loginOwner);
router.post('/forgot-password', authLimiter, forgotPassword);
router.get('/verify-reset-token', authLimiter, verifyResetToken);
router.post('/reset-password', authLimiter, resetPassword);
router.get('/me', requireAuth, getCurrentSession);
router.post('/logout', logoutSession);

export default router;
