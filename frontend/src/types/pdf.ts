export interface PdfPageDimension {
  pageNumber: number;
  width: number;
  height: number;
}

export interface PdfInspectMetadata {
  fileName: string;
  fileSize: number;
  pageCount: number;
  pages: PdfPageDimension[];
}

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

export type ZoomMode = 'fit' | '100' | '125' | '150';

export interface ExtractDownloadResult {
  blob: Blob;
  fileName: string;
  extractedPageCount: number;
}
