import type { PdfRepository } from '../repositories/PdfRepository.js';
import type { PdfInspectResult, PdfSplitResult, UploadedPdfFile } from '../types/pdf.js';
import { parsePageSelection, sanitizeOutputFileName } from '../utils/pageSelection.js';

export interface SplitPdfParams {
  readonly file: UploadedPdfFile;
  readonly pages: string;
  readonly outputFileName?: string;
}

export class PdfService {
  constructor(private readonly pdfRepository: PdfRepository) {}

  async inspectPdf(file: UploadedPdfFile): Promise<PdfInspectResult> {
    const loadedPdf = await this.pdfRepository.loadPdf(file.buffer);
    const pages = loadedPdf.getPagesMetadata();

    return {
      fileName: file.originalName,
      fileSize: file.size,
      pageCount: loadedPdf.pageCount,
      pages,
    };
  }

  async splitPdf(params: SplitPdfParams): Promise<PdfSplitResult> {
    const loadedPdf = await this.pdfRepository.loadPdf(params.file.buffer);
    const extractedPages = parsePageSelection(params.pages, loadedPdf.pageCount);
    const pdfBytes = await loadedPdf.extractPages(extractedPages);
    const fileName = sanitizeOutputFileName(params.outputFileName, params.file.originalName);

    return {
      pdfBytes,
      fileName,
      extractedPages,
      extractedPageCount: extractedPages.length,
    };
  }
}
