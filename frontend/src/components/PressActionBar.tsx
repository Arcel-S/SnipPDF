interface PressActionBarProps {
  pageCount: number;
  selectedCount: number;
  rangeInput: string;
  rangeError: string | null;
  isExtracting: boolean;
  isDisabled: boolean;
  downloadStatus: string | null;
  onRangeInputChange: (value: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onSelectCurrentPage: () => void;
  onExtract: () => void;
}

export function PressActionBar({
  pageCount,
  selectedCount,
  rangeInput,
  rangeError,
  isExtracting,
  isDisabled,
  downloadStatus,
  onRangeInputChange,
  onSelectAll,
  onClear,
  onSelectCurrentPage,
  onExtract,
}: PressActionBarProps) {
  const canExtract = selectedCount > 0 && !rangeError && !isExtracting && !isDisabled;

  return (
    <section className="press-bar" aria-label="Page selection and extraction">
      <div className="press-bar-main">
        <div className="range-control-group">
          <label htmlFor="page-range-input" className="range-label">
            Page range
          </label>
          <input
            id="page-range-input"
            type="text"
            className="range-input"
            aria-label="Page range selection"
            aria-invalid={Boolean(rangeError)}
            aria-describedby={rangeError ? 'range-error-msg' : undefined}
            placeholder="e.g. 1-3, 5"
            value={rangeInput}
            onChange={(event) => onRangeInputChange(event.target.value)}
          />

          <div className="quick-actions">
            <button type="button" className="btn btn-ghost" onClick={onSelectAll}>
              Select All
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClear}>
              Clear
            </button>
            <button type="button" className="btn btn-ghost" onClick={onSelectCurrentPage}>
              Select Current Page
            </button>
          </div>

          <span className="selection-count" data-testid="selection-count">
            {selectedCount} of {pageCount} pages selected
          </span>
        </div>

        <div className="press-cta-group">
          <button
            type="button"
            className="btn btn-press"
            disabled={!canExtract}
            onClick={onExtract}
          >
            {isExtracting ? 'Extracting PDF…' : 'Extract & Download PDF'}
          </button>
        </div>
      </div>

      {(rangeError || downloadStatus) && (
        <div className="press-feedback-row">
          {rangeError && (
            <span id="range-error-msg" className="inline-error" role="alert">
              {rangeError}
            </span>
          )}
          {downloadStatus && !rangeError && (
            <span className="download-status" role="status">
              {downloadStatus}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
