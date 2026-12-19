export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildDefaultExtractedFilename(originalFileName: string): string {
  const stripped = originalFileName.replace(/\.pdf$/i, '').trim();
  const base = stripped || 'document';
  return `${base}-extracted.pdf`;
}

export function parseContentDispositionFilename(
  headerValue: string | null,
  fallback: string,
): string {
  if (!headerValue) {
    return fallback;
  }

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(headerValue);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim()).replace(/^["']|["']$/g, '');
      const base = decoded.split(/[\\/]/).pop()?.trim();
      if (base) {
        return base;
      }
    } catch {
      // Fall through to quoted/unquoted filename parsing.
    }
  }

  const quotedMatch = /filename\s*=\s*"([^"]+)"/i.exec(headerValue);
  if (quotedMatch?.[1]) {
    const base = quotedMatch[1].split(/[\\/]/).pop()?.trim();
    if (base) {
      return base;
    }
  }

  const bareMatch = /filename\s*=\s*([^;\s]+)/i.exec(headerValue);
  if (bareMatch?.[1]) {
    const base = bareMatch[1].replace(/^["']|["']$/g, '').split(/[\\/]/).pop()?.trim();
    if (base) {
      return base;
    }
  }

  return fallback;
}
