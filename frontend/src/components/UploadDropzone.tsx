import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';

interface UploadDropzoneProps {
  isLoading: boolean;
  onFileSelected: (file: File) => void;
}

export function UploadDropzone({ isLoading, onFileSelected }: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isLoading) {
      return;
    }
    onFileSelected(files[0]);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files);
    event.target.value = '';
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    if (!isLoading) {
      setIsDragOver(true);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = isLoading ? 'none' : 'copy';
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    handleFiles(event.dataTransfer?.files ?? null);
  };

  const triggerPicker = () => {
    if (!isLoading) {
      inputRef.current?.click();
    }
  };

  return (
    <section className="upload-stage" aria-label="PDF Upload">
      <div className="upload-editorial">
        <span className="editorial-kicker">Archival Folio Workbench</span>
        <h2 className="editorial-heading">Inspect every sheet. Press only what you need.</h2>
        <p className="editorial-copy">
          Open any multi-page PDF on the light table, read through every page in sequence,
          and extract custom pages or ranges into a clean new document.
        </p>
        <ol className="editorial-steps">
          <li>
            <span className="step-num">01</span>
            <span>Upload a PDF for server verification and crisp local canvas rendering.</span>
          </li>
          <li>
            <span className="step-num">02</span>
            <span>Browse the folio strip or jump directly to any page in the reader.</span>
          </li>
          <li>
            <span className="step-num">03</span>
            <span>Mark thumbnails or type ranges like 1-3, 5, then extract &amp; download.</span>
          </li>
        </ol>
      </div>

      <div
        className="dropzone-card"
        data-drag-over={isDragOver ? 'true' : 'false'}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="dropzone-icon-box" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5Z" />
            <path d="M14 2v5h5" />
            <path d="M12 18v-6" />
            <path d="m9.5 14.5 2.5-2.5 2.5 2.5" />
          </svg>
        </div>

        <h3 className="dropzone-title">
          {isLoading ? 'Inspecting PDF document…' : 'Drop a PDF folio here'}
        </h3>
        <p className="dropzone-hint">
          {isLoading
            ? 'Verifying document structure and preparing page proofs.'
            : 'Drag and drop a .pdf file from your computer, or select one manually.'}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          aria-label="Upload PDF file"
          className="file-input-hidden"
          disabled={isLoading}
          onChange={handleInputChange}
        />

        <button
          type="button"
          className="btn btn-press"
          disabled={isLoading}
          onClick={triggerPicker}
        >
          {isLoading ? 'Loading PDF…' : 'Choose PDF File'}
        </button>

        <span className="dropzone-spec">PDF up to 50 MB · Local rendering · Exact page order</span>
      </div>
    </section>
  );
}
