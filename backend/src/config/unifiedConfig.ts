import path from 'node:path';

export type NodeEnv = 'development' | 'test' | 'production';

export interface AppConfig {
  readonly server: {
    readonly port: number;
    readonly nodeEnv: NodeEnv;
    readonly serveStatic: boolean;
    readonly staticDir: string;
  };
  readonly sentry: {
    readonly dsn: string | undefined;
    readonly environment: string;
    readonly tracesSampleRate: number;
  };
  readonly upload: {
    readonly maxFileSizeBytes: number;
  };
}

function parseNodeEnv(raw: string | undefined): NodeEnv {
  if (raw === 'production' || raw === 'test' || raw === 'development') {
    return raw;
  }
  return 'development';
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  if (Number.isSafeInteger(parsed) && parsed > 0) {
    return parsed;
  }
  return fallback;
}

const DEFAULT_PORT = 3001;
const DEFAULT_MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

const nodeEnv = parseNodeEnv(process.env.NODE_ENV);
const defaultStaticDir = path.resolve(import.meta.dirname, '../../..', 'frontend/dist');
const rawDsn = process.env.SENTRY_DSN?.trim();

export const config: AppConfig = {
  server: {
    port: parsePositiveInt(process.env.PORT, DEFAULT_PORT),
    nodeEnv,
    serveStatic: process.env.SERVE_STATIC === 'true',
    staticDir: process.env.STATIC_DIR?.trim()
      ? path.resolve(process.env.STATIC_DIR.trim())
      : defaultStaticDir,
  },
  sentry: {
    dsn: rawDsn && rawDsn.length > 0 ? rawDsn : undefined,
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || nodeEnv,
    tracesSampleRate: nodeEnv === 'production' ? 0.1 : 0,
  },
  upload: {
    maxFileSizeBytes: parsePositiveInt(
      process.env.MAX_FILE_SIZE_BYTES,
      DEFAULT_MAX_FILE_SIZE_BYTES,
    ),
  },
};
