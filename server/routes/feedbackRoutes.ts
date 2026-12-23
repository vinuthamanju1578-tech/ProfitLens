import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  deleteFeedback,
  getFeedbackById,
  listOwnerFeedback,
  replyToFeedback,
  submitFeedback,
  updateFeedbackStatus,
} from '../controllers/feedbackController.ts';
import { optionalAuth, requireAuth } from '../middleware/authMiddleware.ts';
import { requireRole } from '../middleware/roleMiddleware.ts';

const router = Router();

const feedbackSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many messages sent. Please wait a few minutes and try again.' },
});

const feedbackReplyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many replies sent. Please wait a few minutes and try again.' },
});

router.post('/', feedbackSubmitLimiter, optionalAuth, submitFeedback);
router.get('/', requireAuth, requireRole('owner'), listOwnerFeedback);
router.get('/:id', requireAuth, requireRole('owner'), getFeedbackById);
router.post('/:id/reply', requireAuth, requireRole('owner'), feedbackReplyLimiter, replyToFeedback);
router.patch('/:id', requireAuth, requireRole('owner'), updateFeedbackStatus);
router.delete('/:id', requireAuth, requireRole('owner'), deleteFeedback);

export default router;
