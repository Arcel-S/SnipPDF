import * as Sentry from '@sentry/node';
import { config } from './config/unifiedConfig.js';

export interface CapturedExceptionRecord {
  readonly timestamp: string;
  readonly message: string;
  readonly context?: Record<string, unknown>;
}

const MAX_LOCAL_CAPTURE_ENTRIES = 50;
const localCaptureBuffer: CapturedExceptionRecord[] = [];
let sentryInitialized = false;

if (config.sentry.dsn) {
  Sentry.init({
    dsn: config.sentry.dsn,
    environment: config.sentry.environment,
    tracesSampleRate: config.sentry.tracesSampleRate,
  });
  sentryInitialized = true;
}

export function isSentryActive(): boolean {
  return sentryInitialized;
}

export function captureException(error: unknown, context?: Record<string, unknown>): void {
  if (sentryInitialized) {
    Sentry.captureException(error, context ? { extra: context } : undefined);
    return;
  }

  const message = error instanceof Error ? error.message : String(error);
  if (localCaptureBuffer.length >= MAX_LOCAL_CAPTURE_ENTRIES) {
    localCaptureBuffer.shift();
  }
  localCaptureBuffer.push({
    timestamp: new Date().toISOString(),
    message,
    ...(context ? { context } : {}),
  });
}

export function getCapturedExceptions(): readonly CapturedExceptionRecord[] {
  return localCaptureBuffer;
}

export { Sentry };
