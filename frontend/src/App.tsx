import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolioStrip } from './components/FolioStrip';
import { LightTableReader } from './components/LightTableReader';
import { PressActionBar } from './components/PressActionBar';
import { UploadDropzone } from './components/UploadDropzone';
import { loadPdfDocument, type PDFDocumentProxy } from './lib/pdfjs';
import { inspectPdfFile, splitPdfPages } from './services/pdfApi';
import type { PdfInspectMetadata, ZoomMode } from './types/pdf';
import { formatFileSize } from './utils/filename';
import { formatPageSelection, parsePageSelection } from './utils/pageSelection';

export function App() {
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<PdfInspectMetadata | null>(null);
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');

  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [rangeInput, setRangeInput] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);

  const [isInspecting, setIsInspecting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);

  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const uploadSeqRef = useRef(0);
  const inspectAbortRef = useRef<AbortController | null>(null);
  const extractAbortRef = useRef<AbortController | null>(null);

  const selectedSet = useMemo(() => new Set(selectedPages), [selectedPages]);

  useEffect(() => {
    return () => {
      inspectAbortRef.current?.abort();
      extractAbortRef.current?.abort();
      if (pdfDocRef.current) {
        void pdfDocRef.current.destroy();
        pdfDocRef.current = null;
      }
    };
  }, []);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      if (!metadata) {
        return;
      }
      const clamped = Math.max(1, Math.min(metadata.pageCount, nextPage));
      setCurrentPage(clamped);
    },
    [metadata],
  );

  useEffect(() => {
    if (!metadata) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        handlePageChange(currentPage - 1);
      } else if (event.key === 'ArrowRight') {
        handlePageChange(currentPage + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [metadata, currentPage, handlePageChange]);

  const handleFileSelected = async (file: File) => {
    uploadSeqRef.current += 1;
    const seq = uploadSeqRef.current;

    inspectAbortRef.current?.abort();
    extractAbortRef.current?.abort();
    const controller = new AbortController();
    inspectAbortRef.current = controller;

    setIsInspecting(true);
    setGlobalError(null);
    setDownloadStatus(null);

    let nextDoc: PDFDocumentProxy | null = null;
    try {
      const inspectMeta = await inspectPdfFile(file, controller.signal);
      if (seq !== uploadSeqRef.current) {
        return;
      }

      const buffer = await file.arrayBuffer();
      if (seq !== uploadSeqRef.current) {
        return;
      }

      nextDoc = await loadPdfDocument(new Uint8Array(buffer));
      if (seq !== uploadSeqRef.current) {
        await nextDoc.destroy();
        return;
      }

      const previousDoc = pdfDocRef.current;
      pdfDocRef.current = nextDoc;
      if (previousDoc) {
        void previousDoc.destroy();
      }

      setUploadedFile(file);
      setMetadata(inspectMeta);
      setPdfDocument(nextDoc);
      setCurrentPage(1);
      setZoomMode('fit');
      setSelectedPages([]);
      setRangeInput('');
      setRangeError(null);
      setDownloadStatus(null);
    } catch (error) {
      if (nextDoc) {
        void nextDoc.destroy();
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      if (seq === uploadSeqRef.current) {
        setGlobalError(
          error instanceof Error
            ? error.message
            : 'Unable to open the selected PDF file. Please verify it is a valid PDF.',
        );
      }
    } finally {
      if (seq === uploadSeqRef.current) {
        setIsInspecting(false);
      }
    }
  };

  const handleLoadAnother = () => {
    uploadSeqRef.current += 1;
    inspectAbortRef.current?.abort();
    extractAbortRef.current?.abort();

    if (pdfDocRef.current) {
      void pdfDocRef.current.destroy();
      pdfDocRef.current = null;
    }

    setPdfDocument(null);
    setUploadedFile(null);
    setMetadata(null);
    setCurrentPage(1);
    setSelectedPages([]);
    setRangeInput('');
    setRangeError(null);
    setGlobalError(null);
    setDownloadStatus(null);
    setIsInspecting(false);
    setIsExtracting(false);
  };

  const handleRangeInputChange = (rawValue: string) => {
    setRangeInput(rawValue);
    setDownloadStatus(null);
    setGlobalError(null);

    if (!metadata) {
      return;
    }
    if (!rawValue.trim()) {
      setSelectedPages([]);
      setRangeError(null);
      return;
    }

    const parsed = parsePageSelection(rawValue, metadata.pageCount);
    if (parsed.ok) {
      setSelectedPages(parsed.pages);
      setRangeError(null);
    } else {
      setSelectedPages([]);
      setRangeError(parsed.error);
    }
  };

  const applyCanonicalPages = (nextPages: number[]) => {
    const sortedUnique = Array.from(new Set(nextPages)).sort((a, b) => a - b);
    setSelectedPages(sortedUnique);
    setRangeInput(formatPageSelection(sortedUnique));
    setRangeError(null);
    setDownloadStatus(null);
    setGlobalError(null);
  };

  const handleTogglePageSelection = (pageNumber: number) => {
    if (selectedSet.has(pageNumber)) {
      applyCanonicalPages(selectedPages.filter((page) => page !== pageNumber));
    } else {
      applyCanonicalPages([...selectedPages, pageNumber]);
    }
  };

  const handleSelectAll = () => {
    if (!metadata) {
      return;
    }
    const allPages = Array.from({ length: metadata.pageCount }, (_, idx) => idx + 1);
    applyCanonicalPages(allPages);
  };

  const handleClearSelection = () => {
    setSelectedPages([]);
    setRangeInput('');
    setRangeError(null);
    setDownloadStatus(null);
  };

  const handleSelectCurrentPage = () => {
    if (!metadata) {
      return;
    }
    if (selectedSet.has(currentPage)) {
      // Ensure canonical sync if rangeInput was cleared or out-of-sync while keeping current page selected.
      if (rangeError) {
        applyCanonicalPages([currentPage]);
      }
      return;
    }
    applyCanonicalPages([...selectedPages, currentPage]);
  };

  const handleExtract = async () => {
    if (!uploadedFile || !metadata || selectedPages.length === 0 || rangeError || isExtracting) {
      return;
    }

    const pagesExpression = rangeInput.trim() || formatPageSelection(selectedPages);
    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;

    setIsExtracting(true);
    setGlobalError(null);
    setDownloadStatus(null);

    try {
      const result = await splitPdfPages(
        uploadedFile,
        pagesExpression,
        selectedPages.length,
        controller.signal,
      );

      const objectUrl = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = result.fileName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      // Defer revocation so Chromium/Playwright finishes capturing the download stream.
      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 5000);

      setDownloadStatus(
        `Downloaded ${result.fileName} (${result.extractedPageCount} ${
          result.extractedPageCount === 1 ? 'page' : 'pages'
        })`,
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setGlobalError(
        error instanceof Error
          ? error.message
          : 'Failed to extract the selected PDF pages. Please try again.',
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const isDocumentOpen = Boolean(metadata && pdfDocument);

  return (
    <div className="studio-shell">
      <header className="studio-masthead">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M3 2h7l3 3v9H3V2Z" fill="currentColor" />
              <circle cx="8" cy="9.5" r="2.2" fill="#C83E2B" />
            </svg>
          </span>
          <h1 className="brand-title">Folio Press</h1>
          <span className="brand-subtitle">PDF Reader &amp; Extractor</span>
        </div>

        {metadata && (
          <div className="doc-meta-bar">
            <div className="doc-meta-pill" title={metadata.fileName}>
              <span className="doc-meta-name">{metadata.fileName}</span>
              <span className="doc-meta-sep" aria-hidden="true">
                ·
              </span>
              <span>{formatFileSize(metadata.fileSize)}</span>
              <span className="doc-meta-sep" aria-hidden="true">
                ·
              </span>
              <span>
                {metadata.pageCount} {metadata.pageCount === 1 ? 'page' : 'pages'}
              </span>
            </div>

            <button
              type="button"
              className="btn"
              onClick={handleLoadAnother}
            >
              Load another PDF
            </button>
          </div>
        )}
      </header>

      {globalError && (
        <div className="alert-banner" role="alert">
          <span>{globalError}</span>
          <button
            type="button"
            className="btn alert-dismiss"
            onClick={() => setGlobalError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {!isDocumentOpen ? (
        <UploadDropzone isLoading={isInspecting} onFileSelected={handleFileSelected} />
      ) : (
        <div className="workbench">
          <FolioStrip
            pdfDocument={pdfDocument!}
            metadata={metadata!}
            currentPage={currentPage}
            selectedSet={selectedSet}
            onSelectPageView={handlePageChange}
            onTogglePageSelection={handleTogglePageSelection}
          />

          <div className="workspace-main">
            <LightTableReader
              pdfDocument={pdfDocument!}
              pageCount={metadata!.pageCount}
              currentPage={currentPage}
              isCurrentSelected={selectedSet.has(currentPage)}
              zoomMode={zoomMode}
              onPageChange={handlePageChange}
              onZoomChange={setZoomMode}
              onToggleCurrentSelection={() => handleTogglePageSelection(currentPage)}
            />

            <PressActionBar
              pageCount={metadata!.pageCount}
              selectedCount={selectedPages.length}
              rangeInput={rangeInput}
              rangeError={rangeError}
              isExtracting={isExtracting}
              isDisabled={isInspecting}
              downloadStatus={downloadStatus}
              onRangeInputChange={handleRangeInputChange}
              onSelectAll={handleSelectAll}
              onClear={handleClearSelection}
              onSelectCurrentPage={handleSelectCurrentPage}
              onExtract={handleExtract}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
