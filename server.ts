import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

import { connectDatabase, getDatabaseStatus } from './server/config/database.ts';
import { ensureDemoDataSeeded } from './server/services/demoSeedService.ts';
import { errorMiddleware, notFoundApiHandler } from './server/middleware/errorMiddleware.ts';

import authRoutes from './server/routes/authRoutes.ts';
import businessRoutes from './server/routes/businessRoutes.ts';
import salesRoutes from './server/routes/salesRoutes.ts';
import expenseRoutes from './server/routes/expenseRoutes.ts';
import productRoutes from './server/routes/productRoutes.ts';
import inventoryRoutes from './server/routes/inventoryRoutes.ts';
import analysisRoutes from './server/routes/analysisRoutes.ts';
import reportRoutes from './server/routes/reportRoutes.ts';
import chatbotRoutes from './server/routes/chatbotRoutes.ts';
import demoRoutes from './server/routes/demoRoutes.ts';
import feedbackRoutes from './server/routes/feedbackRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function isAllowedOrigin(origin: string, allowedOrigins: Set<string>): boolean {
  const normalized = origin.replace(/\/$/, '');
  if (allowedOrigins.has(normalized)) {
    return true;
  }
  return (
    /^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(normalized) ||
    /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com$/i.test(normalized) ||
    /^https:\/\/[a-z0-9.-]+\.usercontent\.goog$/i.test(normalized) ||
    /^https:\/\/[a-z0-9.-]+\.google\.com$/i.test(normalized)
  );
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);

  const allowedOrigins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  if (process.env.APP_URL) {
    allowedOrigins.add(process.env.APP_URL.replace(/\/$/, ''));
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        callback(null, isAllowedOrigin(origin, allowedOrigins));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Start MongoDB + demo seeding in the background so port 3000 binds immediately
  const dbReadyPromise = connectDatabase()
    .then(async (info) => {
      await ensureDemoDataSeeded();
      return info;
    })
    .catch((err) => {
      console.error('[Database Startup Error]', err instanceof Error ? err.message : err);
      throw err;
    });

  // Prevent unhandled rejection from crashing the process before a request arrives
  dbReadyPromise.catch(() => {});

  app.get('/api/health', (_req, res) => {
    const dbStatus = getDatabaseStatus();
    if (dbStatus.error) {
      res.status(503).json({
        status: 'error',
        database: 'disconnected',
        mongoMode: dbStatus.mode,
        persistent: false,
        error: dbStatus.error,
      });
      return;
    }
    res.json({
      status: 'ok',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'connecting',
      mongoMode: dbStatus.mode,
      persistent: dbStatus.persistent,
      ...(dbStatus.warning ? { warning: dbStatus.warning } : {}),
    });
  });

  app.use('/api', async (_req, res, next) => {
    try {
      await dbReadyPromise;
      next();
    } catch (err) {
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : 'Database is currently unavailable. Please verify MONGODB_URI configuration.',
      });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/business', businessRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/analysis', analysisRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/chatbot', chatbotRoutes);
  app.use('/api/demo', demoRoutes);
  app.use('/api/feedback', feedbackRoutes);

  app.use('/api', notFoundApiHandler);
  app.use(errorMiddleware);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] ProfitLens MERN Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Startup Error]', err);
  process.exit(1);
});
