export type ParsePageSelectionResult =
  | { ok: true; pages: number[] }
  | { ok: false; error: string };

const SINGLE_PAGE_RE = /^\d+$/;
const PAGE_RANGE_RE = /^(\d+)-(\d+)$/;

export function parsePageSelection(raw: string, pageCount: number): ParsePageSelectionResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter at least one page or range (e.g. 1-3, 5).' };
  }

  const tokens = trimmed.split(',');
  const seen = new Set<number>();
  const ordered: number[] = [];

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) {
      return {
        ok: false,
        error: 'Empty entry in page list. Remove extra commas (e.g. 1-3, 5).',
      };
    }

    if (SINGLE_PAGE_RE.test(token)) {
      const page = Number(token);
      if (!Number.isSafeInteger(page) || page < 1) {
        return { ok: false, error: `Page "${token}" must be a positive integer (1 or higher).` };
      }
      if (page > pageCount) {
        return {
          ok: false,
          error: `Page ${page} is out of range (document has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}).`,
        };
      }
      if (!seen.has(page)) {
        seen.add(page);
        ordered.push(page);
      }
      continue;
    }

    const rangeMatch = PAGE_RANGE_RE.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) {
        return { ok: false, error: `Range "${token}" must use positive page numbers (1 or higher).` };
      }
      if (start > end) {
        return {
          ok: false,
          error: `Range "${token}" is descending; start page must not exceed end page.`,
        };
      }
      // Bounds-check upper bound before expanding range to prevent huge array allocation.
      if (end > pageCount) {
        return {
          ok: false,
          error: `Page ${end} in range "${token}" is out of range (document has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}).`,
        };
      }
      for (let page = start; page <= end; page += 1) {
        if (!seen.has(page)) {
          seen.add(page);
          ordered.push(page);
        }
      }
      continue;
    }

    return {
      ok: false,
      error: `Invalid page syntax "${token}". Use numbers or ascending ranges like 1-3, 5.`,
    };
  }

  return { ok: true, pages: ordered };
}

export function formatPageSelection(pages: readonly number[]): string {
  const uniqueSorted = Array.from(
    new Set(pages.filter((page) => Number.isSafeInteger(page) && page >= 1)),
  ).sort((a, b) => a - b);

  if (uniqueSorted.length === 0) {
    return '';
  }

  const parts: string[] = [];
  let runStart = uniqueSorted[0];
  let runEnd = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const page = uniqueSorted[i];
    if (page === runEnd + 1) {
      runEnd = page;
    } else {
      parts.push(runStart === runEnd ? `${runStart}` : `${runStart}-${runEnd}`);
      runStart = page;
      runEnd = page;
    }
  }
  parts.push(runStart === runEnd ? `${runStart}` : `${runStart}-${runEnd}`);

  return parts.join(', ');
}
