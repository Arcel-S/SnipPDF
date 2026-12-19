import { describe, expect, it, vi } from 'vitest';
import type { LoadedPdfHandle, PdfRepository } from '../../repositories/PdfRepository.js';
import { PdfService } from '../../services/pdfService.js';
import type { UploadedPdfFile } from '../../types/pdf.js';
import { AppError } from '../../utils/AppError.js';

function makeUploadedFile(overrides: Partial<UploadedPdfFile> = {}): UploadedPdfFile {
  return {
    originalName: 'sample report.pdf',
    mimeType: 'application/pdf',
    size: 1024,
    buffer: Buffer.from('%PDF-1.7\n'),
    ...overrides,
  };
}

describe('PdfService', () => {
  it('inspectPdf delegates to PdfRepository and returns metadata', async () => {
    const fakeHandle: LoadedPdfHandle = {
      pageCount: 2,
      getPagesMetadata: vi.fn().mockReturnValue([
        { pageNumber: 1, width: 612, height: 792 },
        { pageNumber: 2, width: 595, height: 842 },
      ]),
      extractPages: vi.fn(),
    };
    const mockRepo = {
      loadPdf: vi.fn().mockResolvedValue(fakeHandle),
    } as unknown as PdfRepository;

    const service = new PdfService(mockRepo);
    const file = makeUploadedFile();
    const result = await service.inspectPdf(file);

    expect(mockRepo.loadPdf).toHaveBeenCalledWith(file.buffer);
    expect(result).toEqual({
      fileName: 'sample report.pdf',
      fileSize: 1024,
      pageCount: 2,
      pages: [
        { pageNumber: 1, width: 612, height: 792 },
        { pageNumber: 2, width: 595, height: 842 },
      ],
    });
  });

  it('splitPdf resolves ordered deduplicated pages and extracts them', async () => {
    const expectedBytes = new Uint8Array([37, 80, 68, 70]);
    const extractPages = vi.fn().mockResolvedValue(expectedBytes);
    const fakeHandle: LoadedPdfHandle = {
      pageCount: 5,
      getPagesMetadata: vi.fn(),
      extractPages,
    };
    const mockRepo = {
      loadPdf: vi.fn().mockResolvedValue(fakeHandle),
    } as unknown as PdfRepository;

    const service = new PdfService(mockRepo);
    const result = await service.splitPdf({
      file: makeUploadedFile(),
      pages: '4, 1-2, 2',
    });

    expect(extractPages).toHaveBeenCalledWith([4, 1, 2]);
    expect(result).toEqual({
      pdfBytes: expectedBytes,
      fileName: 'sample-report-extracted.pdf',
      extractedPages: [4, 1, 2],
      extractedPageCount: 3,
    });
  });

  it('splitPdf does not call extractPages when selection is out of range', async () => {
    const extractPages = vi.fn();
    const fakeHandle: LoadedPdfHandle = {
      pageCount: 3,
      getPagesMetadata: vi.fn(),
      extractPages,
    };
    const mockRepo = {
      loadPdf: vi.fn().mockResolvedValue(fakeHandle),
    } as unknown as PdfRepository;

    const service = new PdfService(mockRepo);

    await expect(
      service.splitPdf({
        file: makeUploadedFile(),
        pages: '1-9999999',
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'PAGE_OUT_OF_RANGE',
    } satisfies Partial<AppError>);

    expect(extractPages).not.toHaveBeenCalled();
  });
});
