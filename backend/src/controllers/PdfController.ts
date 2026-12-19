import type { Request, Response } from 'express';
import type { PdfService } from '../services/pdfService.js';
import { validateSplitBody, validateUploadedPdf } from '../validators/pdf.schema.js';
import { BaseController } from './BaseController.js';

export class PdfController extends BaseController {
  constructor(private readonly pdfService: PdfService) {
    super();
  }

  async inspect(req: Request, res: Response): Promise<void> {
    try {
      const file = validateUploadedPdf(req.file);
      const result = await this.pdfService.inspectPdf(file);
      this.handleSuccess(res, result);
    } catch (error) {
      this.handleError(error, res, 'PdfController.inspect');
    }
  }

  async split(req: Request, res: Response): Promise<void> {
    try {
      const file = validateUploadedPdf(req.file);
      const body = validateSplitBody(req.body);

      const result = await this.pdfService.splitPdf({
        file,
        pages: body.pages,
        ...(body.outputFileName !== undefined ? { outputFileName: body.outputFileName } : {}),
      });

      this.handleBinary(res, result.pdfBytes, {
        fileName: result.fileName,
        headers: {
          'X-Extracted-Page-Count': String(result.extractedPageCount),
          'X-Extracted-Pages': result.extractedPages.join(','),
        },
      });
    } catch (error) {
      this.handleError(error, res, 'PdfController.split');
    }
  }
}
