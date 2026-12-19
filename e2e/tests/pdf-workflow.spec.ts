import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import {
  FIVE_PAGE_SPEC,
  attachRuntimeErrorCollectors,
  createSamplePdf,
  extractPdfTextPerPage,
  inspectPdfWithPdfLib,
} from './helpers/pdfHelpers.js';

async function expectCanvasRenderedWithInk(canvas: Locator, label: string): Promise<void> {
  await expect(canvas, `${label} should be visible`).toBeVisible();
  await expect
    .poll(
      async () =>
        canvas.evaluate((el) => {
          if (!(el instanceof HTMLCanvasElement)) return { ready: false, hasInk: false };
          if (el.width <= 0 || el.height <= 0) return { ready: false, hasInk: false };
          const ctx = el.getContext('2d');
          if (!ctx) return { ready: false, hasInk: false };
          const data = ctx.getImageData(0, 0, el.width, el.height).data;
          if (data.length < 4) return { ready: false, hasInk: false };
          const r0 = data[0];
          const g0 = data[1];
          const b0 = data[2];
          const a0 = data[3];
          for (let i = 4; i < data.length; i += 16) {
            if (
              data[i] !== r0 ||
              data[i + 1] !== g0 ||
              data[i + 2] !== b0 ||
              data[i + 3] !== a0
            ) {
              return { ready: true, hasInk: true };
            }
          }
          return { ready: true, hasInk: false };
        }),
      { message: `${label} should render non-blank PDF content` },
    )
    .toEqual({ ready: true, hasInk: true });
}

test.describe('PDF Viewing and Splitting E2E Workflow', () => {
  test('uploads a 5-page PDF, navigates all pages, selects ranges, and downloads a valid extracted PDF', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollectors(page);
    const pdfBuffer = await createSamplePdf(FIVE_PAGE_SPEC);

    await page.goto('/');

    const fileInput = page.locator('input[type="file"]');
    await expect(fileInput).toBeAttached();

    const [inspectResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/pdf/inspect') && res.request().method() === 'POST',
      ),
      fileInput.setInputFiles({
        name: 'five-page-sample.pdf',
        mimeType: 'application/pdf',
        buffer: pdfBuffer,
      }),
    ]);

    expect(inspectResponse.status()).toBe(200);
    const inspectBody = (await inspectResponse.json()) as {
      data: { pageCount: number; fileName: string };
    };
    expect(inspectBody.data.pageCount).toBe(5);

    await expect(page.getByText(/Page\s+1\s+of\s+5/i)).toBeVisible();

    // Verify main reader + 5 folio thumbnail canvases render real non-blank PDF pixels.
    const canvases = page.locator('canvas');
    await expect
      .poll(async () => canvases.count(), {
        message: 'Expected main reader canvas plus 5 folio thumbnail canvases',
      })
      .toBeGreaterThanOrEqual(6);

    const canvasCount = await canvases.count();
    for (let i = 0; i < canvasCount; i += 1) {
      await expectCanvasRenderedWithInk(canvases.nth(i), `canvas[${i}]`);
    }

    // Navigate through all 5 pages via Next button.
    const nextButton = page.getByRole('button', { name: /next/i });
    const prevButton = page.getByRole('button', { name: /prev(?:ious)?/i });

    for (let expectedPage = 2; expectedPage <= 5; expectedPage += 1) {
      await nextButton.click();
      await expect(page.getByText(new RegExp(`Page\\s+${expectedPage}\\s+of\\s+5`, 'i'))).toBeVisible();
      await expectCanvasRenderedWithInk(canvases.first(), `reader page ${expectedPage}`);
    }

    // Verify Previous navigation, thumbnail navigation, and Jump-to-page navigation.
    await prevButton.click();
    await expect(page.getByText(/Page\s+4\s+of\s+5/i)).toBeVisible();

    await page.getByRole('button', { name: 'View page 3' }).click();
    await expect(page.getByText(/Page\s+3\s+of\s+5/i)).toBeVisible();

    const jumpControl = page.getByLabel(/jump to page/i);
    await jumpControl.fill('2');
    await jumpControl.press('Enter');
    await expect(page.getByText(/Page\s+2\s+of\s+5/i)).toBeVisible();

    // Test UI click-based thumbnail selection toggle before entering range string.
    const rangeInput = page.getByLabel('Page range selection');
    await expect(rangeInput).toBeVisible();

    await page.getByRole('button', { name: 'Select page 3' }).click();
    await expect(page.getByText(/1\s+of\s+5\s+pages?\s+selected/i)).toBeVisible();
    await expect(rangeInput).toHaveValue('3');

    await page.getByRole('button', { name: /^clear$/i }).click();
    await expect(page.getByText(/0\s+of\s+5\s+pages?\s+selected/i)).toBeVisible();

    // Enter an ordered mixed page & range selection: "5, 1-2" -> [5, 1, 2].
    await rangeInput.fill('5, 1-2');
    await expect(rangeInput).toHaveValue('5, 1-2');
    await expect(page.getByText(/3\s+of\s+5\s+pages?\s+selected/i)).toBeVisible();

    const extractButton = page.getByRole('button', { name: /extract\s*&\s*download\s*pdf/i });
    await expect(extractButton).toBeEnabled();

    const [splitResponse, download] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/pdf/split') && res.request().method() === 'POST',
      ),
      page.waitForEvent('download'),
      extractButton.click(),
    ]);

    expect(splitResponse.status()).toBe(200);
    expect(splitResponse.headers()['content-type']).toContain('application/pdf');
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sep-tools-pdf-e2e-'));
    const downloadedPath = path.join(tempDir, download.suggestedFilename());
    try {
      await download.saveAs(downloadedPath);
      const downloadedBytes = await fs.readFile(downloadedPath);

      expect(downloadedBytes.length).toBeGreaterThan(100);
      expect(downloadedBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

      // Validate structure and per-page dimensions with pdf-lib.
      const pdfLibMeta = await inspectPdfWithPdfLib(downloadedBytes);
      expect(pdfLibMeta.pageCount).toBe(3);
      expect(pdfLibMeta.dimensions).toEqual([
        { width: FIVE_PAGE_SPEC[4].width, height: FIVE_PAGE_SPEC[4].height },
        { width: FIVE_PAGE_SPEC[0].width, height: FIVE_PAGE_SPEC[0].height },
        { width: FIVE_PAGE_SPEC[1].width, height: FIVE_PAGE_SPEC[1].height },
      ]);

      // Validate exact extracted per-page text contents and order with pdfjs-dist.
      const extractedTexts = await extractPdfTextPerPage(downloadedBytes);
      expect(extractedTexts).toHaveLength(3);
      expect(extractedTexts[0]).toContain('DOC_PAGE_FIVE');
      expect(extractedTexts[0]).toContain('ECHO_MARKER');
      expect(extractedTexts[1]).toContain('DOC_PAGE_ONE');
      expect(extractedTexts[1]).toContain('ALPHA_MARKER');
      expect(extractedTexts[2]).toContain('DOC_PAGE_TWO');
      expect(extractedTexts[2]).toContain('BRAVO_MARKER');

      const combinedText = extractedTexts.join('\n');
      expect(combinedText).not.toContain('DOC_PAGE_THREE');
      expect(combinedText).not.toContain('DOC_PAGE_FOUR');
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }

    expect(errors.pageErrors, 'Expected zero uncaught page errors').toEqual([]);
    expect(errors.consoleErrors, 'Expected zero console.error messages').toEqual([]);
    expect(errors.requestFailures, 'Expected zero failed network requests').toEqual([]);
    expect(errors.httpErrors, 'Expected zero HTTP >= 400 responses').toEqual([]);
  });

  test('handles invalid non-PDF uploads and invalid page ranges gracefully without crashes', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollectors(page);
    const pdfBuffer = await createSamplePdf(FIVE_PAGE_SPEC);

    await page.goto('/');

    const fileInput = page.locator('input[type="file"]');

    // 1. Upload non-PDF file and verify clear error response and UI feedback.
    const [invalidInspectRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/pdf/inspect') && res.request().method() === 'POST',
      ),
      fileInput.setInputFiles({
        name: 'not-a-pdf.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Plain text pretending to be a PDF', 'utf8'),
      }),
    ]);

    expect(invalidInspectRes.status()).toBe(415);
    const alertBanner = page.getByRole('alert');
    await expect(alertBanner).toBeVisible();
    await expect(alertBanner).toContainText(/pdf|unsupported|invalid/i);

    // 2. Recover cleanly by uploading a valid 5-page PDF.
    const [validInspectRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/pdf/inspect') && res.request().method() === 'POST',
      ),
      fileInput.setInputFiles({
        name: 'recovery-sample.pdf',
        mimeType: 'application/pdf',
        buffer: pdfBuffer,
      }),
    ]);

    expect(validInspectRes.status()).toBe(200);
    await expect(page.getByText(/Page\s+1\s+of\s+5/i)).toBeVisible();

    const rangeInput = page.getByLabel('Page range selection');
    const extractButton = page.getByRole('button', { name: /extract\s*&\s*download\s*pdf/i });

    // 3. Out-of-range page selection disables extraction and shows validation feedback.
    await rangeInput.fill('99');
    await expect(extractButton).toBeDisabled();
    await expect(page.getByRole('alert')).toContainText(/out of range|exceeds|between 1 and 5|1–5|1-5/i);

    // 4. Reversed/invalid range syntax disables extraction and shows validation feedback.
    await rangeInput.fill('5-2');
    await expect(extractButton).toBeDisabled();
    await expect(page.getByRole('alert')).toContainText(/descending|invalid|ascending|range|syntax/i);

    // 5. Recover with valid selection and verify download works cleanly.
    await rangeInput.fill('2, 4');
    await expect(extractButton).toBeEnabled();

    const [splitResponse, download] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/pdf/split') && res.request().method() === 'POST',
      ),
      page.waitForEvent('download'),
      extractButton.click(),
    ]);

    expect(splitResponse.status()).toBe(200);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sep-tools-pdf-e2e-neg-'));
    const downloadedPath = path.join(tempDir, download.suggestedFilename());
    try {
      await download.saveAs(downloadedPath);
      const downloadedBytes = await fs.readFile(downloadedPath);
      const extractedTexts = await extractPdfTextPerPage(downloadedBytes);
      expect(extractedTexts).toHaveLength(2);
      expect(extractedTexts[0]).toContain('DOC_PAGE_TWO');
      expect(extractedTexts[1]).toContain('DOC_PAGE_FOUR');
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }

    // In negative upload tests, Chromium logs the intentional 415 fetch as a console resource error.
    const unexpectedConsoleErrors = errors.consoleErrors.filter(
      (msg) => !/Failed to load resource: the server responded with a status of 415/i.test(msg),
    );
    const unexpectedHttpErrors = errors.httpErrors.filter(
      (entry) => !(entry.url.includes('/api/pdf/inspect') && entry.status === 415),
    );
    const server5xxErrors = errors.httpErrors.filter((entry) => entry.status >= 500);

    expect(errors.pageErrors, 'Expected zero uncaught page errors').toEqual([]);
    expect(errors.requestFailures, 'Expected zero failed network requests').toEqual([]);
    expect(server5xxErrors, 'Expected zero 5xx server responses').toEqual([]);
    expect(unexpectedHttpErrors, 'Expected only the intentional 415 inspect response').toEqual([]);
    expect(unexpectedConsoleErrors, 'Expected zero unexpected console errors').toEqual([]);
  });
});
