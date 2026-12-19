import { Router, type RequestHandler } from 'express';
import type { PdfController } from '../controllers/PdfController.js';
import { asyncErrorWrapper } from '../middleware/asyncErrorWrapper.js';

export function createPdfRoutes(
  pdfController: PdfController,
  uploadPdfMiddleware: RequestHandler,
): Router {
  const router = Router();

  router.post(
    '/inspect',
    uploadPdfMiddleware,
    asyncErrorWrapper((req, res) => pdfController.inspect(req, res)),
  );

  router.post(
    '/split',
    uploadPdfMiddleware,
    asyncErrorWrapper((req, res) => pdfController.split(req, res)),
  );

  return router;
}
