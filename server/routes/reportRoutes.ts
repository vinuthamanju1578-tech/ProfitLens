import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  deleteSavedReport,
  generateBusinessReport,
  getSavedReportById,
  listSavedReports,
  uploadOwnerBusinessReport,
} from '../controllers/reportController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { loadOwnerBusiness, requireRole } from '../middleware/roleMiddleware.ts';
import { MAX_UPLOAD_BYTES } from '../services/fileUploadParserService.ts';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const lower = (file.originalname || '').toLowerCase();
    const allowedExt = lower.endsWith('.csv') || lower.endsWith('.pdf') || lower.endsWith('.zip');
    const allowedMime = [
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'text/plain',
      'application/pdf',
      'application/zip',
      'application/x-zip-compressed',
      'application/x-zip',
      'multipart/x-zip',
      'application/octet-stream',
    ].includes(file.mimetype);

    if (allowedExt && allowedMime) {
      cb(null, true);
    } else {
      cb(new Error('Only .csv, .pdf, and .zip files up to 5 MB are supported.'));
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
        res.status(400).json({ error: 'Uploaded file is too large. Maximum size is 5 MB.' });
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

router.use(requireAuth, requireRole('owner'), loadOwnerBusiness);
router.post('/generate', generateBusinessReport);
router.post('/upload', handleUploadMiddleware, uploadOwnerBusinessReport);
router.get('/saved', listSavedReports);
router.get('/saved/:id', getSavedReportById);
router.delete('/saved/:id', deleteSavedReport);

export default router;
