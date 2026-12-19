import { useEffect, useRef, useState } from 'react';
import {
  isRenderingCancelledError,
  type PDFDocumentProxy,
  type RenderTask,
} from '../lib/pdfjs';
import type { PdfInspectMetadata, PdfPageDimension } from '../types/pdf';

interface FolioStripProps {
  pdfDocument: PDFDocumentProxy;
  metadata: PdfInspectMetadata;
  currentPage: number;
  selectedSet: ReadonlySet<number>;
  onSelectPageView: (pageNumber: number) => void;
  onTogglePageSelection: (pageNumber: number) => void;
}

interface FolioThumbnailProps {
  pdfDocument: PDFDocumentProxy;
  pageMeta: PdfPageDimension;
  lazy: boolean;
  isCurrent: boolean;
  isSelected: boolean;
  onView: (pageNumber: number) => void;
  onToggleSelect: (pageNumber: number) => void;
}

function FolioThumbnail({
  pdfDocument,
  pageMeta,
  lazy,
  isCurrent,
  isSelected,
  onView,
  onToggleSelect,
}: FolioThumbnailProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [shouldRender, setShouldRender] = useState(!lazy);

  useEffect(() => {
    setShouldRender(!lazy);
  }, [lazy, pdfDocument]);

  useEffect(() => {
    if (!lazy || shouldRender) {
      return;
    }
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldRender(true);
          observer.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [lazy, shouldRender]);

  useEffect(() => {
    if (!shouldRender) {
      return;
    }

    let cancelled = false;

    const renderThumbnail = async () => {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }

      try {
        const page = await pdfDocument.getPage(pageMeta.pageNumber);
        if (cancelled) {
          return;
        }

        const canvas = canvasRef.current;
        if (!canvas) {
          return;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return;
        }

        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 176;
        const scale = targetWidth / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssViewport = page.getViewport({ scale });
        const renderViewport = page.getViewport({ scale: scale * dpr });

        canvas.width = Math.max(1, Math.floor(renderViewport.width));
        canvas.height = Math.max(1, Math.floor(renderViewport.height));
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const task = page.render({
          canvasContext: ctx,
          viewport: renderViewport,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          renderTaskRef.current = null;
        }
      } catch (error) {
        if (!isRenderingCancelledError(error) && !cancelled) {
          // Thumbnail failure should not crash the workspace; main reader remains operational.
        }
      }
    };

    void renderThumbnail();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDocument, pageMeta.pageNumber, shouldRender]);

  const formattedIndex = String(pageMeta.pageNumber).padStart(2, '0');

  return (
    <div
      ref={cardRef}
      className="folio-card"
      data-page={pageMeta.pageNumber}
      data-current={isCurrent ? 'true' : 'false'}
      data-selected={isSelected ? 'true' : 'false'}
    >
      <div className="folio-card-top">
        <span className="folio-index">{formattedIndex}</span>
        <button
          type="button"
          className="folio-select-btn"
          aria-label={`Select page ${pageMeta.pageNumber}`}
          aria-pressed={isSelected}
          onClick={(event) => {
            event.stopPropagation();
            onToggleSelect(pageMeta.pageNumber);
          }}
        >
          {isSelected ? '✓' : '+'}
        </button>
      </div>

      <button
        type="button"
        className="folio-preview-btn"
        aria-label={`View page ${pageMeta.pageNumber}`}
        aria-current={isCurrent ? 'page' : undefined}
        onClick={() => onView(pageMeta.pageNumber)}
      >
        <canvas
          ref={canvasRef}
          className="folio-canvas"
          aria-hidden="true"
        />
      </button>

      <div className="folio-card-foot">
        <span>
          {Math.round(pageMeta.width)}×{Math.round(pageMeta.height)}
        </span>
        {isCurrent && <span className="folio-viewing-tag">Viewing</span>}
      </div>
    </div>
  );
}

export function FolioStrip({
  pdfDocument,
  metadata,
  currentPage,
  selectedSet,
  onSelectPageView,
  onTogglePageSelection,
}: FolioStripProps) {
  const useLazy = metadata.pageCount > 40;

  return (
    <aside className="folio-strip" aria-label="Page thumbnails">
      <div className="folio-strip-header">
        <span>Folio Strip</span>
        <span>{metadata.pageCount} sheets</span>
      </div>
      <div className="folio-list">
        {metadata.pages.map((pageMeta) => (
          <FolioThumbnail
            key={pageMeta.pageNumber}
            pdfDocument={pdfDocument}
            pageMeta={pageMeta}
            lazy={useLazy}
            isCurrent={currentPage === pageMeta.pageNumber}
            isSelected={selectedSet.has(pageMeta.pageNumber)}
            onView={onSelectPageView}
            onToggleSelect={onTogglePageSelection}
          />
        ))}
      </div>
    </aside>
  );
}
