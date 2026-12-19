import type { RequestHandler } from 'express';
import multer from 'multer';

export function createPdfUploadMiddleware(maxFileSizeBytes: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
  });

  return upload.single('file');
}
