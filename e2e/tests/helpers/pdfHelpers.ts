import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const require = createRequire(import.meta.url);
pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
  require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs'),
).href;
const STANDARD_FONT_DATA_URL = `${path.join(
  path.dirname(require.resolve('pdfjs-dist/package.json')),
  'standard_fonts',
)}${path.sep}`;

export interface SamplePageSpec {
  label: string;
  marker: string;
  width: number;
  height: number;
}

export const FIVE_PAGE_SPEC: SamplePageSpec[] = [
  { label: 'DOC_PAGE_ONE', marker: 'ALPHA_MARKER', width: 612, height: 792 },
  { label: 'DOC_PAGE_TWO', marker: 'BRAVO_MARKER', width: 595, height: 842 },
  { label: 'DOC_PAGE_THREE', marker: 'CHARLIE_MARKER', width: 612, height: 792 },
  { label: 'DOC_PAGE_FOUR', marker: 'DELTA_MARKER', width: 700, height: 500 },
  { label: 'DOC_PAGE_FIVE', marker: 'ECHO_MARKER', width: 612, height: 792 },
];

export async function createSamplePdf(
  specs: SamplePageSpec[] = FIVE_PAGE_SPEC,
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  specs.forEach((spec, index) => {
    const page = doc.addPage([spec.width, spec.height]);
    page.drawText(`${spec.label} ${spec.marker}`, {
      x: 56,
      y: spec.height - 96,
      size: 22,
      font,
      color: rgb(0.08, 0.08, 0.08),
    });
    page.drawText(`Page ${index + 1} of ${specs.length}`, {
      x: 56,
      y: spec.height - 140,
      size: 14,
      font,
      color: rgb(0.25, 0.25, 0.25),
    });
    page.drawRectangle({
      x: 56,
      y: spec.height - 220,
      width: 180,
      height: 44,
      color: rgb(0.78, 0.24, 0.17),
    });
  });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export async function inspectPdfWithPdfLib(bytes: Uint8Array): Promise<{
  pageCount: number;
  dimensions: Array<{ width: number; height: number }>;
}> {
  const doc = await PDFDocument.load(bytes);
  const pages = doc.getPages();
  return {
    pageCount: doc.getPageCount(),
    dimensions: pages.map((p) => {
      const size = p.getSize();
      return {
        width: Math.round(size.width),
        height: Math.round(size.height),
      };
    }),
  };
}

export async function extractPdfTextPerPage(bytes: Uint8Array): Promise<string[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
    useWorkerFetch: false,
    isEvalSupported: false,
  });

  const doc = await loadingTask.promise;
  try {
    const texts: string[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      texts.push(pageText);
    }
    return texts;
  } finally {
    await doc.destroy();
  }
}

export interface RuntimeErrorCollectors {
  pageErrors: string[];
  consoleErrors: string[];
  requestFailures: string[];
  httpErrors: Array<{ url: string; status: number }>;
}

export function attachRuntimeErrorCollectors(page: Page): RuntimeErrorCollectors {
  const collectors: RuntimeErrorCollectors = {
    pageErrors: [],
    consoleErrors: [],
    requestFailures: [],
    httpErrors: [],
  };

  page.on('pageerror', (err) => {
    collectors.pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      collectors.consoleErrors.push(msg.text());
    }
  });

  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText ?? 'unknown failure';
    collectors.requestFailures.push(`${req.method()} ${req.url()} (${failure})`);
  });

  page.on('response', (res) => {
    if (res.status() >= 400) {
      collectors.httpErrors.push({ url: res.url(), status: res.status() });
    }
  });

  return collectors;
}
