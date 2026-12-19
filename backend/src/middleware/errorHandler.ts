import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { captureException } from '../instrument.js';
import { AppError, formatErrorResponse, mapErrorToHttpPayload } from '../utils/AppError.js';

export function apiNotFoundHandler(req: Request, res: Response): void {
  res.status(404).json(
    formatErrorResponse('NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found.`),
  );
}

function normalizeMiddlewareError(error: unknown): unknown {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new AppError(
        413,
        'FILE_TOO_LARGE',
        'Uploaded PDF file exceeds the maximum allowed size limit.',
        { multerCode: error.code },
      );
    }

    return new AppError(
      400,
      'INVALID_MULTIPART_REQUEST',
      error.message || 'Invalid multipart upload request.',
      { multerCode: error.code, ...(error.field ? { field: error.field } : {}) },
    );
  }

  if (
    error instanceof SyntaxError &&
    (('status' in error && error.status === 400) ||
      ('type' in error && error.type === 'entity.parse.failed'))
  ) {
    return new AppError(400, 'INVALID_JSON_BODY', 'Malformed JSON request body.');
  }

  if (error instanceof Error) {
    const isMultipartParseError =
      /multipart|boundary not found|unexpected end of form|malformed part/i.test(error.message);
    if (isMultipartParseError) {
      return new AppError(
        400,
        'INVALID_MULTIPART_REQUEST',
        'Malformed multipart/form-data request.',
      );
    }
  }

  return error;
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  const normalizedError = normalizeMiddlewareError(error);
  captureException(normalizedError, { context: 'errorHandler' });

  const { statusCode, body } = mapErrorToHttpPayload(normalizedError);
  res.status(statusCode).json(body);
}
