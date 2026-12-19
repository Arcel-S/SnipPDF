import path from 'node:path';
import { AppError } from './AppError.js';

export type PageSelectionToken =
  | { readonly type: 'single'; readonly page: number }
  | { readonly type: 'range'; readonly start: number; readonly end: number };

const SINGLE_PAGE_REGEX = /^\d+$/;
const PAGE_RANGE_REGEX = /^(\d+)-(\d+)$/;

function parseSafePositiveInt(raw: string): number | null {
  if (!SINGLE_PAGE_REGEX.test(raw)) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    return null;
  }
  return value;
}

export function parsePageSelectionTokens(rawInput: string): PageSelectionToken[] {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    throw new AppError(
      400,
      'INVALID_PAGE_SELECTION',
      'Page selection must not be empty.',
    );
  }

  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AppError(
        400,
        'INVALID_PAGE_SELECTION',
        'Invalid JSON array syntax in page selection.',
      );
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new AppError(
        400,
        'INVALID_PAGE_SELECTION',
        'Page selection JSON array must contain at least one positive integer.',
      );
    }

    const tokens: PageSelectionToken[] = [];
    for (const item of parsed) {
      if (typeof item !== 'number' || !Number.isSafeInteger(item) || item < 1) {
        throw new AppError(
          400,
          'INVALID_PAGE_SELECTION',
          'All elements in page selection JSON array must be safe positive integers.',
        );
      }
      tokens.push({ type: 'single', page: item });
    }
    return tokens;
  }

  const rawTokens = trimmed.split(',');
  const tokens: PageSelectionToken[] = [];

  for (const rawToken of rawTokens) {
    const token = rawToken.trim();
    if (token.length === 0) {
      throw new AppError(
        400,
        'INVALID_PAGE_SELECTION',
        'Page selection contains an empty token.',
      );
    }

    if (SINGLE_PAGE_REGEX.test(token)) {
      const page = parseSafePositiveInt(token);
      if (page === null) {
        throw new AppError(
          400,
          'INVALID_PAGE_SELECTION',
          `Invalid page number "${token}". Pages must be safe positive integers.`,
        );
      }
      tokens.push({ type: 'single', page });
      continue;
    }

    const rangeMatch = PAGE_RANGE_REGEX.exec(token);
    if (rangeMatch) {
      const startRaw = rangeMatch[1];
      const endRaw = rangeMatch[2];
      const start = startRaw ? parseSafePositiveInt(startRaw) : null;
      const end = endRaw ? parseSafePositiveInt(endRaw) : null;

      if (start === null || end === null || start > end) {
        throw new AppError(
          400,
          'INVALID_PAGE_SELECTION',
          `Invalid page range "${token}". Ranges must be ascending positive integers (e.g., 1-3).`,
        );
      }
      tokens.push({ type: 'range', start, end });
      continue;
    }

    throw new AppError(
      400,
      'INVALID_PAGE_SELECTION',
      `Invalid page selection token "${token}". Use page numbers or ranges like "1, 3-5".`,
    );
  }

  return tokens;
}

export function parsePageSelection(rawInput: string, pageCount: number): number[] {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
    throw new AppError(422, 'INVALID_PDF', 'PDF document has an invalid page count.');
  }

  const tokens = parsePageSelectionTokens(rawInput);

  // Bounds check BEFORE expanding ranges (DoS / OOM protection)
  for (const token of tokens) {
    if (token.type === 'single') {
      if (token.page > pageCount) {
        throw new AppError(
          422,
          'PAGE_OUT_OF_RANGE',
          `Requested page ${token.page} exceeds document page count (${pageCount}).`,
          { requestedPage: token.page, pageCount },
        );
      }
    } else if (token.end > pageCount) {
      throw new AppError(
        422,
        'PAGE_OUT_OF_RANGE',
        `Requested range ${token.start}-${token.end} exceeds document page count (${pageCount}).`,
        { rangeStart: token.start, rangeEnd: token.end, pageCount },
      );
    }
  }

  const seen = new Set<number>();
  const orderedPages: number[] = [];

  for (const token of tokens) {
    if (token.type === 'single') {
      if (!seen.has(token.page)) {
        seen.add(token.page);
        orderedPages.push(token.page);
      }
    } else {
      for (let page = token.start; page <= token.end; page += 1) {
        if (!seen.has(page)) {
          seen.add(page);
          orderedPages.push(page);
        }
      }
    }
  }

  return orderedPages;
}

function extractSanitizedStem(rawName: string): string {
  const leaf = rawName.split(/[\\/]/).pop() ?? '';
  const base = path.basename(leaf);
  const safeChars = base.replace(/[^a-zA-Z0-9._-]/g, '-');
  const withoutPdfExt = safeChars.replace(/\.pdf$/i, '');
  const withoutLeadingDotsOrHyphens = withoutPdfExt.replace(/^[.-]+/, '');
  return withoutLeadingDotsOrHyphens.slice(0, 100);
}

export function sanitizeOutputFileName(
  outputFileName?: string,
  originalFileName?: string,
): string {
  if (outputFileName) {
    const requestedStem = extractSanitizedStem(outputFileName);
    if (requestedStem.length > 0) {
      return `${requestedStem}.pdf`;
    }
  }

  if (originalFileName) {
    const originalStem = extractSanitizedStem(originalFileName);
    if (originalStem.length > 0) {
      const suffix = '-extracted';
      const maxBaseLength = 100 - suffix.length;
      const fallbackStem = `${originalStem.slice(0, maxBaseLength)}${suffix}`;
      return `${fallbackStem}.pdf`;
    }
  }

  return 'extracted.pdf';
}
