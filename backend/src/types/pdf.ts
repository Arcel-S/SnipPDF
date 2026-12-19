export interface PdfPageInfo {
  readonly pageNumber: number;
  readonly width: number;
  readonly height: number;
}

export interface PdfInspectResult {
  readonly fileName: string;
  readonly fileSize: number;
  readonly pageCount: number;
  readonly pages: PdfPageInfo[];
}

export interface PdfSplitResult {
  readonly pdfBytes: Uint8Array;
  readonly fileName: string;
  readonly extractedPages: number[];
  readonly extractedPageCount: number;
}

export interface UploadedPdfFile {
  readonly originalName: string;
  readonly mimeType: string;
  readonly size: number;
  readonly buffer: Buffer;
}

export interface HealthStatus {
  readonly status: 'ok';
  readonly service: string;
  readonly timestamp: string;
}
