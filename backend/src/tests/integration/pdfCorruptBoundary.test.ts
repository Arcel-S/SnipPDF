import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';

async function createTruncatedMixedPdf(): Promise<Buffer> {
  const specs = [
    { width: 595.28, height: 841.89, label: 'MIXED_P1_A4_PORTRAIT', color: rgb(0.8, 0.1, 0.1) },
    { width: 612, height: 792, label: 'MIXED_P2_LETTER_PORTRAIT', color: rgb(0.1, 0.2, 0.8) },
    { width: 792, height: 612, label: 'MIXED_P3_LANDSCAPE', color: rgb(0.1, 0.6, 0.2) },
    { width: 612, height: 1008, label: 'MIXED_P4_LEGAL_PORTRAIT', color: rgb(0.6, 0.4, 0.1) },
    { width: 500, height: 500, label: 'MIXED_P5_SQUARE', color: rgb(0.5, 0.1, 0.6) },
  ];

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const [i, spec] of specs.entries()) {
    const page = doc.addPage([spec.width, spec.height]);
    page.drawRectangle({ x: 40, y: 40, width: 140, height: 80, color: spec.color });
    page.drawText(`${spec.label} :: PAGE_${i + 1}`, {
      x: 50,
      y: spec.height - 80,
      size: 16,
      font,
      color: rgb(0.05, 0.05, 0.05),
    });
    if (i === 4) {
      page.drawText('ROTATED_STAMP_5', {
        x: 200,
        y: 250,
        size: 14,
        font,
        rotate: degrees(15),
        color: rgb(0.2, 0.2, 0.2),
      });
    }
  }

  const fullBytes = Buffer.from(await doc.save());
  return fullBytes.subarray(0, Math.floor(fullBytes.length / 2));
}

function createNoRootTrailerPdf(): Buffer {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<< /Size 2 >>\nstartxref\n9\n%%EOF',
    'ascii',
  );
}

function createMissingPagesRefPdf(): Buffer {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 99 0 R >>\nendobj\ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n58\n%%EOF',
    'ascii',
  );
}

function createBadMediaBoxPdf(): Buffer {
  return Buffer.from(
    [
      '%PDF-1.4',
      '1 0 obj',
      '<< /Type /Catalog /Pages 2 0 R >>',
      'endobj',
      '2 0 obj',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      'endobj',
      '3 0 obj',
      '<< /Type /Page /Parent 2 0 R /MediaBox (not-an-array) >>',
      'endobj',
      'xref',
      '0 4',
      '0000000000 65535 f ',
      '0000000009 00000 n ',
      '0000000058 00000 n ',
      '0000000115 00000 n ',
      'trailer',
      '<< /Size 4 /Root 1 0 R >>',
      'startxref',
      '200',
      '%%EOF',
    ].join('\n'),
    'ascii',
  );
}

describe('Corrupt / truncated PDF structural boundary regressions', () => {
  const app = createApp();
  let truncatedMixedPdf: Buffer;

  beforeAll(async () => {
    truncatedMixedPdf = await createTruncatedMixedPdf();
  });

  it('returns 422 INVALID_PDF (not 500) for truncated PDFs on inspect and split', async () => {
    const inspectRes = await request(app)
      .post('/api/pdf/inspect')
      .attach('file', truncatedMixedPdf, {
        filename: 'truncated.pdf',
        contentType: 'application/pdf',
      });

    expect(inspectRes.status).toBe(422);
    expect(inspectRes.body.error.code).toBe('INVALID_PDF');

    const splitRes = await request(app)
      .post('/api/pdf/split')
      .field('pages', '1')
      .attach('file', truncatedMixedPdf, {
        filename: 'truncated.pdf',
        contentType: 'application/pdf',
      });

    expect(splitRes.status).toBe(422);
    expect(splitRes.body.error.code).toBe('INVALID_PDF');
  });

  it('returns 422 INVALID_PDF (not 500) when catalog, pages ref, or MediaBox is corrupt', async () => {
    const cases: Array<{ name: string; buffer: Buffer }> = [
      { name: 'no-root.pdf', buffer: createNoRootTrailerPdf() },
      { name: 'missing-pages-ref.pdf', buffer: createMissingPagesRefPdf() },
      { name: 'bad-mediabox.pdf', buffer: createBadMediaBoxPdf() },
    ];

    for (const fixture of cases) {
      const inspectRes = await request(app)
        .post('/api/pdf/inspect')
        .attach('file', fixture.buffer, {
          filename: fixture.name,
          contentType: 'application/pdf',
        });

      expect(inspectRes.status, `${fixture.name} inspect status`).toBe(422);
      expect(inspectRes.body.error.code, `${fixture.name} inspect code`).toBe('INVALID_PDF');
    }

    for (const fixture of cases.slice(0, 2)) {
      const splitRes = await request(app)
        .post('/api/pdf/split')
        .field('pages', '1')
        .attach('file', fixture.buffer, {
          filename: fixture.name,
          contentType: 'application/pdf',
        });

      expect(splitRes.status, `${fixture.name} split status`).toBe(422);
      expect(splitRes.body.error.code, `${fixture.name} split code`).toBe('INVALID_PDF');
    }
  });
});
