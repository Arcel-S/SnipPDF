import { z } from 'zod';
import type { UploadedPdfFile } from '../types/pdf.js';
import { AppError } from '../utils/AppError.js';

const PDF_MAGIC_BYTES = Buffer.from('%PDF-', 'ascii');
const MAGIC_SCAN_LIMIT = 1024;
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/octet-stream',
]);

export const splitPdfBodySchema = z.object({
  pages: z
    .string({
      required_error: 'Page selection is required.',
      invalid_type_error: 'Page selection must be a string.',
    })
    .trim()
    .min(1, 'Page selection must not be empty.'),
  outputFileName: z.string().optional(),
});

export type SplitPdfBodyInput = z.infer<typeof splitPdfBodySchema>;

export const uploadedFileSchema = z.object({
  originalname: z.string().min(1),
  mimetype: z.string(),
  size: z.number().int().nonnegative(),
  buffer: z.custom<Buffer>((val) => Buffer.isBuffer(val), {
    message: 'Uploaded file buffer is missing.',
  }),
});

export function hasPdfMagicHeader(buffer: Buffer): boolean {
  const head = buffer.subarray(0, Math.min(buffer.length, MAGIC_SCAN_LIMIT));
  return head.includes(PDF_MAGIC_BYTES);
}

export function validateUploadedPdf(rawFile: Express.Multer.File | undefined): UploadedPdfFile {
  if (!rawFile) {
    throw new AppError(400, 'MISSING_FILE', 'A PDF file upload in field "file" is required.');
  }

  const parsed = uploadedFileSchema.safeParse(rawFile);
  if (!parsed.success) {
    throw new AppError(400, 'INVALID_MULTIPART_REQUEST', 'Invalid uploaded file payload.');
  }

  const file = parsed.data;
  const normalizedMime = file.mimetype.toLowerCase().split(';')[0]?.trim() ?? '';

  if (normalizedMime.length > 0 && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      `Unsupported file media type "${file.mimetype}". Only PDF files are allowed.`,
    );
  }

  if (file.buffer.length === 0) {
    throw new AppError(422, 'INVALID_PDF', 'Uploaded PDF file is empty (0 bytes).');
  }

  if (!hasPdfMagicHeader(file.buffer)) {
    throw new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Uploaded file is not a valid PDF (missing %PDF- signature).',
    );
  }

  return {
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.buffer.length,
    buffer: file.buffer,
  };
}

export function validateSplitBody(rawBody: unknown): SplitPdfBodyInput {
  const parsed = splitPdfBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new AppError(
      400,
      'INVALID_PAGE_SELECTION',
      firstIssue?.message ?? 'Invalid page selection payload.',
      { issues: parsed.error.issues },
    );
  }

  return parsed.data;
}
