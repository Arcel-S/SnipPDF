import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

const PAGE_MARKERS = [
  'PAGE_ALPHA_1',
  'PAGE_BETA_2',
  'PAGE_GAMMA_3',
  'PAGE_DELTA_4',
] as const;

async function createSampleFourPagePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const [index, marker] of PAGE_MARKERS.entries()) {
    const page = doc.addPage([612, 792]);
    page.drawText(`${marker} — Document page ${index + 1}`, {
      x: 72,
      y: 700,
      size: 18,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
  }

  return Buffer.from(await doc.save());
}

function createZeroPagePdf(): Buffer {
  const body = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    '<< /Type /Pages /Kids [] /Count 0 >>',
    'endobj',
    'xref',
    '0 3',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    'trailer',
    '<< /Size 3 /Root 1 0 R >>',
    'startxref',
    '110',
    '%%EOF',
  ].join('\n');
  return Buffer.from(body, 'ascii');
}

function createEncryptedFixturePdf(): Buffer {
  // Minimal valid PDF structure whose trailer references an /Encrypt dictionary
  const body = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    'endobj',
    '3 0 obj',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    'endobj',
    '4 0 obj',
    '<< /Filter /Standard /V 1 /R 2 /O (12345678901234567890123456789012) /U (12345678901234567890123456789012) /P -4 >>',
    'endobj',
    'xref',
    '0 5',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000188 00000 n ',
    'trailer',
    '<< /Size 5 /Root 1 0 R /Encrypt 4 0 R >>',
    'startxref',
    '340',
    '%%EOF',
  ].join('\n');
  return Buffer.from(body, 'ascii');
}

async function extractTextPerPageWithPdfJs(pdfBuffer: Buffer): Promise<string[]> {
  const loadingTask = getDocument({
    data: new Uint8Array(pdfBuffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const texts: string[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim();
      texts.push(pageText);
    }
    return texts;
  } finally {
    await pdfDoc.destroy();
  }
}

const binaryParser = (
  res: request.Response,
  callback: (err: Error | null, body: Buffer) => void,
): void => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
  res.on('error', (err: Error) => callback(err, Buffer.alloc(0)));
};

describe('PDF API integration tests', () => {
  const app = createApp();
  let samplePdf: Buffer;
  let zeroPagePdf: Buffer;
  let encryptedPdf: Buffer;

  beforeAll(async () => {
    samplePdf = await createSampleFourPagePdf();
    zeroPagePdf = createZeroPagePdf();
    encryptedPdf = createEncryptedFixturePdf();
  });

  describe('GET /api/health', () => {
    it('returns 200 OK with service status', async () => {
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: 'ok',
        service: 'sep-tools-pdf-backend',
      });
      expect(typeof res.body.data.timestamp).toBe('string');
    });
  });

  describe('POST /api/pdf/inspect', () => {
    it('inspects a valid multi-page PDF and returns page metadata', async () => {
      const res = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', samplePdf, { filename: 'four-pages.pdf', contentType: 'application/pdf' });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        fileName: 'four-pages.pdf',
        fileSize: samplePdf.length,
        pageCount: 4,
        pages: [
          { pageNumber: 1, width: 612, height: 792 },
          { pageNumber: 2, width: 612, height: 792 },
          { pageNumber: 3, width: 612, height: 792 },
          { pageNumber: 4, width: 612, height: 792 },
        ],
      });
    });

    it('returns 400 MISSING_FILE when file field is absent', async () => {
      const res = await request(app).post('/api/pdf/inspect');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('MISSING_FILE');
    });

    it('returns 400 INVALID_MULTIPART_REQUEST on unexpected multer field name', async () => {
      const res = await request(app)
        .post('/api/pdf/inspect')
        .attach('wrongField', samplePdf, {
          filename: 'four-pages.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_MULTIPART_REQUEST');
    });

    it('returns 415 UNSUPPORTED_MEDIA_TYPE for non-PDF MIME or non-PDF bytes', async () => {
      const plainTextRes = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', Buffer.from('hello world'), {
          filename: 'notes.txt',
          contentType: 'text/plain',
        });

      expect(plainTextRes.status).toBe(415);
      expect(plainTextRes.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

      const spoofedPdfRes = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', Buffer.from('not really a pdf file'), {
          filename: 'fake.pdf',
          contentType: 'application/pdf',
        });

      expect(spoofedPdfRes.status).toBe(415);
      expect(spoofedPdfRes.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    });

    it('returns 422 INVALID_PDF for 0-byte, corrupt, and 0-page PDFs', async () => {
      const emptyRes = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', Buffer.alloc(0), {
          filename: 'empty.pdf',
          contentType: 'application/pdf',
        });

      expect(emptyRes.status).toBe(422);
      expect(emptyRes.body.error.code).toBe('INVALID_PDF');

      const corruptRes = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', Buffer.from('%PDF-1.7\ncorrupt_garbage_data_no_trailer'), {
          filename: 'corrupt.pdf',
          contentType: 'application/pdf',
        });

      expect(corruptRes.status).toBe(422);
      expect(corruptRes.body.error.code).toBe('INVALID_PDF');

      const zeroPageRes = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', zeroPagePdf, {
          filename: 'zero-pages.pdf',
          contentType: 'application/pdf',
        });

      expect(zeroPageRes.status).toBe(422);
      expect(zeroPageRes.body.error.code).toBe('INVALID_PDF');
    });

    it('returns 422 ENCRYPTED_PDF for encrypted PDFs', async () => {
      const res = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', encryptedPdf, {
          filename: 'locked.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('ENCRYPTED_PDF');
    });

    it('returns 413 FILE_TOO_LARGE when file exceeds max size limit', async () => {
      const tinyLimitApp = createApp({ maxFileSizeBytes: 1024 });
      const res = await request(tinyLimitApp)
        .post('/api/pdf/inspect')
        .attach('file', samplePdf, {
          filename: 'four-pages.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(413);
      expect(res.body.error.code).toBe('FILE_TOO_LARGE');
    });
  });

  describe('POST /api/pdf/split', () => {
    it('extracts a single individual page and preserves exact readable text', async () => {
      const res = await request(app)
        .post('/api/pdf/split')
        .field('pages', '2')
        .attach('file', samplePdf, {
          filename: 'sample-doc.pdf',
          contentType: 'application/pdf',
        })
        .parse(binaryParser)
        .buffer(true);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="sample-doc-extracted.pdf"',
      );
      expect(res.headers['x-extracted-page-count']).toBe('1');
      expect(res.headers['x-extracted-pages']).toBe('2');

      const outBuffer = res.body as Buffer;
      const loadedDoc = await PDFDocument.load(outBuffer);
      expect(loadedDoc.getPageCount()).toBe(1);

      const pageTexts = await extractTextPerPageWithPdfJs(outBuffer);
      expect(pageTexts).toHaveLength(1);
      expect(pageTexts[0]).toContain('PAGE_BETA_2');
      expect(pageTexts[0]).not.toContain('PAGE_ALPHA_1');
      expect(pageTexts[0]).not.toContain('PAGE_GAMMA_3');
      expect(pageTexts[0]).not.toContain('PAGE_DELTA_4');
    });

    it('extracts out-of-order ranges with deduplication and exact per-page text order', async () => {
      const res = await request(app)
        .post('/api/pdf/split')
        .field('pages', '4, 1-2, 2')
        .field('outputFileName', '../my split (report).PDF')
        .attach('file', samplePdf, {
          filename: 'sample-doc.pdf',
          contentType: 'application/pdf',
        })
        .parse(binaryParser)
        .buffer(true);

      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="my-split--report-.pdf"',
      );
      expect(res.headers['x-extracted-page-count']).toBe('3');
      expect(res.headers['x-extracted-pages']).toBe('4,1,2');

      const outBuffer = res.body as Buffer;
      const loadedDoc = await PDFDocument.load(outBuffer);
      expect(loadedDoc.getPageCount()).toBe(3);

      const pageTexts = await extractTextPerPageWithPdfJs(outBuffer);
      expect(pageTexts).toHaveLength(3);
      expect(pageTexts[0]).toContain('PAGE_DELTA_4');
      expect(pageTexts[1]).toContain('PAGE_ALPHA_1');
      expect(pageTexts[2]).toContain('PAGE_BETA_2');
    });

    it('supports JSON array page selection syntax', async () => {
      const res = await request(app)
        .post('/api/pdf/split')
        .field('pages', '[3, 1]')
        .attach('file', samplePdf, {
          filename: 'sample-doc.pdf',
          contentType: 'application/pdf',
        })
        .parse(binaryParser)
        .buffer(true);

      expect(res.status).toBe(200);
      expect(res.headers['x-extracted-page-count']).toBe('2');
      expect(res.headers['x-extracted-pages']).toBe('3,1');

      const outBuffer = res.body as Buffer;
      const loadedDoc = await PDFDocument.load(outBuffer);
      expect(loadedDoc.getPageCount()).toBe(2);

      const pageTexts = await extractTextPerPageWithPdfJs(outBuffer);
      expect(pageTexts).toHaveLength(2);
      expect(pageTexts[0]).toContain('PAGE_GAMMA_3');
      expect(pageTexts[1]).toContain('PAGE_ALPHA_1');
    });

    it('returns 400 INVALID_PAGE_SELECTION for missing or malformed page selections', async () => {
      const invalidCases = ['', '0', '5-2', 'abc', '[1.5]', '[]'];

      for (const pagesValue of invalidCases) {
        const res = await request(app)
          .post('/api/pdf/split')
          .field('pages', pagesValue)
          .attach('file', samplePdf, {
            filename: 'sample-doc.pdf',
            contentType: 'application/pdf',
          });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('INVALID_PAGE_SELECTION');
      }

      const missingPagesRes = await request(app)
        .post('/api/pdf/split')
        .attach('file', samplePdf, {
          filename: 'sample-doc.pdf',
          contentType: 'application/pdf',
        });

      expect(missingPagesRes.status).toBe(400);
      expect(missingPagesRes.body.error.code).toBe('INVALID_PAGE_SELECTION');
    });

    it('returns 422 PAGE_OUT_OF_RANGE when selection exceeds document page count', async () => {
      for (const pagesValue of ['5', '2-5', '1-9999999999']) {
        const res = await request(app)
          .post('/api/pdf/split')
          .field('pages', pagesValue)
          .attach('file', samplePdf, {
            filename: 'sample-doc.pdf',
            contentType: 'application/pdf',
          });

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('PAGE_OUT_OF_RANGE');
      }
    });

    it('returns 400 MISSING_FILE when file is omitted from split request', async () => {
      const res = await request(app).post('/api/pdf/split').field('pages', '1');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('MISSING_FILE');
    });

    it('returns 400 INVALID_JSON_BODY for malformed JSON payloads', async () => {
      const res = await request(app)
        .post('/api/pdf/inspect')
        .set('Content-Type', 'application/json')
        .send('{invalid');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_JSON_BODY');
    });
  });

  describe('API 404 & static serving fallback ordering', () => {
    let tempDistDir: string;

    beforeAll(() => {
      tempDistDir = mkdtempSync(path.join(os.tmpdir(), 'sep-tools-pdf-static-'));
      writeFileSync(path.join(tempDistDir, 'index.html'), '<html><body>SPA</body></html>');
    });

    afterAll(() => {
      rmSync(tempDistDir, { recursive: true, force: true });
    });

    it('returns JSON 404 for unknown /api/* routes even when serveStatic is enabled', async () => {
      const staticApp = createApp({ serveStatic: true, staticDir: tempDistDir });

      const apiRes = await request(staticApp).get('/api/does-not-exist');
      expect(apiRes.status).toBe(404);
      expect(apiRes.body.error.code).toBe('NOT_FOUND');

      const spaRes = await request(staticApp).get('/some-client-route');
      expect(spaRes.status).toBe(200);
      expect(spaRes.text).toContain('SPA');
    });
  });
});
