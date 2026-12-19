import type { Response } from 'express';
import { captureException } from '../instrument.js';
import { mapErrorToHttpPayload } from '../utils/AppError.js';

export interface BinaryResponseOptions {
  readonly fileName: string;
  readonly headers?: Record<string, string>;
}

export abstract class BaseController {
  protected handleSuccess<T>(res: Response, data: T, statusCode = 200): void {
    res.status(statusCode).json({ data });
  }

  protected handleBinary(
    res: Response,
    buffer: Buffer | Uint8Array,
    options: BinaryResponseOptions,
  ): void {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${options.fileName}"`,
    );

    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        res.setHeader(key, value);
      }
    }

    res.status(200).send(Buffer.from(buffer));
  }

  protected handleError(error: unknown, res: Response, context: string): void {
    if (res.headersSent) {
      return;
    }

    captureException(error, { context });
    const { statusCode, body } = mapErrorToHttpPayload(error);
    res.status(statusCode).json(body);
  }
}
