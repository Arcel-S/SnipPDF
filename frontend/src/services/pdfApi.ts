import type {
  ApiErrorPayload,
  ExtractDownloadResult,
  PdfInspectMetadata,
} from '../types/pdf';
import {
  buildDefaultExtractedFilename,
  parseContentDispositionFilename,
} from '../utils/filename';

async function extractErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const payload = (await response.json()) as ApiErrorPayload;
      const msg = payload?.error?.message?.trim();
      if (msg) {
        return msg;
      }
    }
    const text = (await response.text()).trim();
    if (text) {
      return text;
    }
  } catch {
    // Ignore parse error and fall back to status message.
  }
  return `${fallback} (HTTP ${response.status})`;
}

export async function inspectPdfFile(
  file: File,
  signal?: AbortSignal,
): Promise<PdfInspectMetadata> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch('/api/pdf/inspect', {
    method: 'POST',
    body: formData,
    signal,
  });

  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Failed to inspect PDF file');
    throw new Error(message);
  }

  const body = (await response.json()) as { data?: PdfInspectMetadata };
  if (!body?.data || !Array.isArray(body.data.pages)) {
    throw new Error('Unexpected response format from PDF inspection service.');
  }

  return body.data;
}

export async function splitPdfPages(
  file: File,
  pagesExpression: string,
  fallbackCount: number,
  signal?: AbortSignal,
): Promise<ExtractDownloadResult> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('pages', pagesExpression);

  const response = await fetch('/api/pdf/split', {
    method: 'POST',
    body: formData,
    signal,
  });

  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Failed to extract selected PDF pages');
    throw new Error(message);
  }

  const blob = await response.blob();
  const fallbackName = buildDefaultExtractedFilename(file.name);
  const fileName = parseContentDispositionFilename(
    response.headers.get('content-disposition'),
    fallbackName,
  );
  const headerCount = Number(response.headers.get('x-extracted-page-count'));
  const extractedPageCount =
    Number.isSafeInteger(headerCount) && headerCount > 0 ? headerCount : fallbackCount;

  return {
    blob,
    fileName,
    extractedPageCount,
  };
}
