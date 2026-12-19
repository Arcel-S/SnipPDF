import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';

export function isRenderingCancelledError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const maybeError = error as { name?: string };
  return (
    error instanceof pdfjsLib.RenderingCancelledException ||
    maybeError.name === 'RenderingCancelledException'
  );
}

export async function loadPdfDocument(bytes: Uint8Array): Promise<pdfjsLib.PDFDocumentProxy> {
  // Pass an independent byte copy because pdf.js may transfer the buffer to its worker.
  const copy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });
  return loadingTask.promise;
}
