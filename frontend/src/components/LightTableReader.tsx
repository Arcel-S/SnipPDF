import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  isRenderingCancelledError,
  type PDFDocumentProxy,
  type RenderTask,
} from '../lib/pdfjs';
import type { ZoomMode } from '../types/pdf';

interface LightTableReaderProps {
  pdfDocument: PDFDocumentProxy;
  pageCount: number;
  currentPage: number;
  isCurrentSelected: boolean;
  zoomMode: ZoomMode;
  onPageChange: (pageNumber: number) => void;
  onZoomChange: (zoom: ZoomMode) => void;
  onToggleCurrentSelection: () => void;
}

const ZOOM_OPTIONS: { mode: ZoomMode; label: string }[] = [
  { mode: 'fit', label: 'Fit' },
  { mode: '100', label: '100%' },
  { mode: '125', label: '125%' },
  { mode: '150', label: '150%' },
];

export function LightTableReader({
  pdfDocument,
  pageCount,
  currentPage,
  isCurrentSelected,
  zoomMode,
  onPageChange,
  onZoomChange,
  onToggleCurrentSelection,
}: LightTableReaderProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const isJumpFocusedRef = useRef(false);

  const [containerWidth, setContainerWidth] = useState(760);
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedPage, setRenderedPage] = useState<number>(0);
  const [jumpValue, setJumpValue] = useState(String(currentPage));

  useEffect(() => {
    if (!isJumpFocusedRef.current) {
      setJumpValue(String(currentPage));
    }
  }, [currentPage]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      return;
    }

    const updateWidth = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) {
        setContainerWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const renderPage = async () => {
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }

      setIsRendering(true);
      setRenderError(null);

      try {
        const page = await pdfDocument.getPage(currentPage);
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
        let scale = 1;
        if (zoomMode === 'fit') {
          const availableWidth = Math.max(240, containerWidth - 64);
          scale = Math.min(2, Math.max(0.4, availableWidth / baseViewport.width));
        } else {
          scale = Number(zoomMode) / 100;
        }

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
          setRenderedPage(currentPage);
          setIsRendering(false);
        }
      } catch (error) {
        if (isRenderingCancelledError(error) || cancelled) {
          return;
        }
        setIsRendering(false);
        setRenderError('Unable to render this page in the browser preview.');
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDocument, currentPage, zoomMode, containerWidth]);

  const handleJumpChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    setJumpValue(raw);
    const parsed = Number(raw);
    if (/^\d+$/.test(raw.trim()) && Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= pageCount) {
      onPageChange(parsed);
    }
  };

  const commitJump = () => {
    const parsed = Number(jumpValue.trim());
    if (
      /^\d+$/.test(jumpValue.trim()) &&
      Number.isSafeInteger(parsed) &&
      parsed >= 1 &&
      parsed <= pageCount
    ) {
      onPageChange(parsed);
      setJumpValue(String(parsed));
    } else {
      setJumpValue(String(currentPage));
    }
  };

  const handleJumpKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitJump();
      event.currentTarget.blur();
    }
  };

  return (
    <main className="reader-column" aria-label="Document reader">
      <div className="reader-toolbar">
        <div className="reader-nav-group">
          <button
            type="button"
            className="btn"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
          >
            Previous
          </button>

          <span className="page-counter" data-testid="page-indicator">
            Page {currentPage} of {pageCount}
          </span>

          <button
            type="button"
            className="btn"
            disabled={currentPage >= pageCount}
            onClick={() => onPageChange(currentPage + 1)}
          >
            Next
          </button>

          <label className="jump-label">
            <span>Jump</span>
            <input
              type="number"
              className="jump-input"
              aria-label="Jump to page"
              min={1}
              max={pageCount}
              value={jumpValue}
              onFocus={() => {
                isJumpFocusedRef.current = true;
              }}
              onBlur={() => {
                isJumpFocusedRef.current = false;
                commitJump();
              }}
              onChange={handleJumpChange}
              onKeyDown={handleJumpKeyDown}
            />
          </label>
        </div>

        <div className="reader-zoom-group">
          <button
            type="button"
            className={`btn ${isCurrentSelected ? 'btn-mark-active' : ''}`}
            aria-pressed={isCurrentSelected}
            onClick={onToggleCurrentSelection}
          >
            {isCurrentSelected ? `Deselect Page ${currentPage}` : `Select Page ${currentPage}`}
          </button>

          <div className="zoom-segmented" role="group" aria-label="Zoom level">
            {ZOOM_OPTIONS.map((option) => (
              <button
                key={option.mode}
                type="button"
                className={`btn ${zoomMode === option.mode ? 'btn-active' : ''}`}
                aria-pressed={zoomMode === option.mode}
                onClick={() => onZoomChange(option.mode)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={viewportRef} className="light-table">
        <div className="sheet-frame">
          <canvas
            ref={canvasRef}
            className="reader-canvas"
            data-testid="reader-canvas"
            data-rendered-page={renderedPage}
            aria-label={`Page ${currentPage} of ${pageCount}`}
          />
          {isRendering && (
            <div className="sheet-loading-overlay" aria-live="polite">
              Rendering page {currentPage}…
            </div>
          )}
          {renderError && (
            <div className="sheet-loading-overlay" role="alert">
              {renderError}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
