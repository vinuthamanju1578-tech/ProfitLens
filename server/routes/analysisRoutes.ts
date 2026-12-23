import { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import {
  analyzePublicBusiness,
  analyzeUploadedBusinessFile,
  deletePublicAnalysis,
  getOwnerAuditHistory,
  getOwnerDashboard,
  getOwnerHistoricalTrends,
  getPublicAnalysisHistory,
  runOwnerLossAudit,
  syncOwnerHistoricalTrends,
  updateOwnerWarningStatus,
} from '../controllers/analysisController.ts';
import { optionalAuth, requireAuth } from '../middleware/authMiddleware.ts';
import { loadOwnerBusiness, requireRole } from '../middleware/roleMiddleware.ts';
import { MAX_UPLOAD_BYTES } from '../services/fileUploadParserService.ts';

const router = Router();

const aiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many analysis requests. Please wait a moment and try again.' },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const lower = (file.originalname || '').toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.pdf') || lower.endsWith('.zip')) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Please choose a .csv, .pdf, or .zip file.'));
    }
  },
});

function handleUploadMiddleware(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'File is too large. Maximum allowed size is 5 MB.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid file upload.',
    });
  });
}

// Public Business Loss Checker (available to anyone; saves to user history when signed in)
router.post('/public/check', optionalAuth, aiLimiter, analyzePublicBusiness);
router.post('/upload', optionalAuth, aiLimiter, handleUploadMiddleware, analyzeUploadedBusinessFile);
router.get('/public/history', requireAuth, getPublicAnalysisHistory);
router.delete('/public/history/:id', requireAuth, deletePublicAnalysis);

// Owner Dashboard, Loss Audit, Historical Trends & Early Warning System (strictly Business Owner role)
router.get('/owner/dashboard', requireAuth, requireRole('owner'), loadOwnerBusiness, getOwnerDashboard);
router.post('/owner/audit', requireAuth, requireRole('owner'), loadOwnerBusiness, aiLimiter, runOwnerLossAudit);
router.get('/owner/audits', requireAuth, requireRole('owner'), loadOwnerBusiness, getOwnerAuditHistory);
router.get('/owner/trends', requireAuth, requireRole('owner'), loadOwnerBusiness, getOwnerHistoricalTrends);
router.post('/owner/trends/sync', requireAuth, requireRole('owner'), loadOwnerBusiness, syncOwnerHistoricalTrends);
router.patch('/owner/warnings/:id', requireAuth, requireRole('owner'), loadOwnerBusiness, updateOwnerWarningStatus);

export default router;
