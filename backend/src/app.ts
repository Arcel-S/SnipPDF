import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import { config } from './config/unifiedConfig.js';
import { HealthController } from './controllers/HealthController.js';
import { PdfController } from './controllers/PdfController.js';
import { apiNotFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { createPdfUploadMiddleware } from './middleware/uploadMiddleware.js';
import { PdfRepository } from './repositories/PdfRepository.js';
import { createHealthRoutes } from './routes/healthRoutes.js';
import { createPdfRoutes } from './routes/pdfRoutes.js';
import { PdfService } from './services/pdfService.js';

export interface CreateAppOptions {
  readonly maxFileSizeBytes?: number;
  readonly serveStatic?: boolean;
  readonly staticDir?: string;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const maxFileSizeBytes = options.maxFileSizeBytes ?? config.upload.maxFileSizeBytes;
  const serveStatic = options.serveStatic ?? config.server.serveStatic;
  const staticDir = options.staticDir ?? config.server.staticDir;

  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: true,
      exposedHeaders: [
        'Content-Disposition',
        'X-Extracted-Page-Count',
        'X-Extracted-Pages',
      ],
    }),
  );
  app.use(express.json());

  const pdfRepository = new PdfRepository();
  const pdfService = new PdfService(pdfRepository);
  const pdfController = new PdfController(pdfService);
  const healthController = new HealthController();
  const uploadPdfMiddleware = createPdfUploadMiddleware(maxFileSizeBytes);

  app.use('/api/health', createHealthRoutes(healthController));
  app.use('/api/pdf', createPdfRoutes(pdfController, uploadPdfMiddleware));

  // Register /api/* JSON 404 catch-all BEFORE SPA static fallback
  app.all('/api/*', apiNotFoundHandler);

  if (serveStatic) {
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
