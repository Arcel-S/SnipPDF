import { PDFDocument } from 'pdf-lib';
import type { PdfPageInfo } from '../types/pdf.js';
import { AppError } from '../utils/AppError.js';

export interface LoadedPdfHandle {
  readonly pageCount: number;
  getPagesMetadata(): PdfPageInfo[];
  extractPages(oneBasedPages: readonly number[]): Promise<Uint8Array>;
}

function isEncryptedError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return error.name === 'EncryptedPDFError' || /encrypt/i.test(error.message);
}

function mapPdfLibError(error: unknown, fallbackMessage: string): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (isEncryptedError(error)) {
    return new AppError(
      422,
      'ENCRYPTED_PDF',
      'Encrypted or password-protected PDF files cannot be processed.',
    );
  }

  return new AppError(422, 'INVALID_PDF', fallbackMessage);
}

export class PdfRepository {
  async loadPdf(pdfBytes: Uint8Array): Promise<LoadedPdfHandle> {
    if (pdfBytes.length === 0) {
      throw new AppError(422, 'INVALID_PDF', 'Uploaded PDF file is empty (0 bytes).');
    }

    let sourceDoc: PDFDocument;
    let pageCount: number;
    try {
      sourceDoc = await PDFDocument.load(pdfBytes, {
        ignoreEncryption: false,
      });

      if (sourceDoc.isEncrypted) {
        throw new AppError(
          422,
          'ENCRYPTED_PDF',
          'Encrypted or password-protected PDF files cannot be processed.',
        );
      }

      pageCount = sourceDoc.getPageCount();
    } catch (error) {
      throw mapPdfLibError(
        error,
        'The uploaded file is corrupt or cannot be parsed as a PDF.',
      );
    }

    if (pageCount < 1) {
      throw new AppError(422, 'INVALID_PDF', 'PDF document contains no pages.');
    }

    return {
      pageCount,
      getPagesMetadata: (): PdfPageInfo[] => {
        try {
          const pages = sourceDoc.getPages();
          return pages.map((page, index) => {
            const { width, height } = page.getSize();
            if (!Number.isFinite(width) || !Number.isFinite(height)) {
              throw new AppError(
                422,
                'INVALID_PDF',
                'PDF document contains invalid page dimensions.',
              );
            }
            return {
              pageNumber: index + 1,
              width: Math.round(width * 100) / 100,
              height: Math.round(height * 100) / 100,
            };
          });
        } catch (error) {
          throw mapPdfLibError(
            error,
            'PDF document has corrupt page tree or page metadata.',
          );
        }
      },
      extractPages: async (oneBasedPages: readonly number[]): Promise<Uint8Array> => {
        try {
          const outputDoc = await PDFDocument.create();
          const zeroBasedIndices = oneBasedPages.map((pageNumber) => pageNumber - 1);
          const copiedPages = await outputDoc.copyPages(sourceDoc, zeroBasedIndices);

          for (const copiedPage of copiedPages) {
            outputDoc.addPage(copiedPage);
          }

          return await outputDoc.save();
        } catch (error) {
          throw mapPdfLibError(
            error,
            'PDF document is corrupt and selected pages could not be extracted.',
          );
        }
      },
    };
  }
}
