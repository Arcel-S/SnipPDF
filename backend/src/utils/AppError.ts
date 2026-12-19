export type ErrorCode =
  | 'MISSING_FILE'
  | 'INVALID_MULTIPART_REQUEST'
  | 'INVALID_JSON_BODY'
  | 'INVALID_PAGE_SELECTION'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'INVALID_PDF'
  | 'ENCRYPTED_PDF'
  | 'PAGE_OUT_OF_RANGE'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export interface ErrorResponseBody {
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly details?: Record<string, unknown>;
  };
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export function formatErrorResponse(
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ErrorResponseBody {
  return {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
}

export function mapErrorToHttpPayload(error: unknown): {
  statusCode: number;
  body: ErrorResponseBody;
} {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: formatErrorResponse(error.code, error.message, error.details),
    };
  }

  return {
    statusCode: 500,
    body: formatErrorResponse('INTERNAL_ERROR', 'An unexpected internal server error occurred.'),
  };
}
