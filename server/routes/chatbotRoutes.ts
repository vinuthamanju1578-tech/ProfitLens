import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  clearChatHistory,
  getChatHistory,
  sendChatMessage,
} from '../controllers/chatbotController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many assistant messages. Please wait a moment.' },
});

router.use(requireAuth);
router.get('/history', getChatHistory);
router.post('/message', chatLimiter, sendChatMessage);
router.delete('/history', clearChatHistory);

export default router;
