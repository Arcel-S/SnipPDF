import { describe, expect, it } from 'vitest';
import { AppError } from '../../utils/AppError.js';
import {
  parsePageSelection,
  parsePageSelectionTokens,
  sanitizeOutputFileName,
} from '../../utils/pageSelection.js';

describe('pageSelection', () => {
  describe('parsePageSelection', () => {
    it('parses single pages and ascending ranges', () => {
      expect(parsePageSelection('1', 5)).toEqual([1]);
      expect(parsePageSelection('1, 3-5', 5)).toEqual([1, 3, 4, 5]);
      expect(parsePageSelection('  2-4 , 1 ', 5)).toEqual([2, 3, 4, 1]);
    });

    it('preserves user order and deduplicates repeated pages on first appearance', () => {
      expect(parsePageSelection('4, 1-2, 2', 5)).toEqual([4, 1, 2]);
      expect(parsePageSelection('3, 1, 3, 2-4, 1', 5)).toEqual([3, 1, 2, 4]);
    });

    it('supports JSON array syntax of positive safe integers', () => {
      expect(parsePageSelection('[4, 1, 2, 1]', 5)).toEqual([4, 1, 2]);
    });

    it('rejects huge ranges BEFORE expanding (DoS/OOM guard)', () => {
      const startedAt = Date.now();
      expect(() => parsePageSelection('1-9999999999', 5)).toThrowError(AppError);
      try {
        parsePageSelection('1-9999999999', 5);
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        const appErr = err as AppError;
        expect(appErr.statusCode).toBe(422);
        expect(appErr.code).toBe('PAGE_OUT_OF_RANGE');
      }
      expect(Date.now() - startedAt).toBeLessThan(100);
    });

    it('returns 422 PAGE_OUT_OF_RANGE for pages exceeding pageCount', () => {
      for (const input of ['6', '2-6', '[1, 6]']) {
        try {
          parsePageSelection(input, 5);
          expect.unreachable(`Expected ${input} to throw PAGE_OUT_OF_RANGE`);
        } catch (err) {
          expect(err).toBeInstanceOf(AppError);
          expect((err as AppError).statusCode).toBe(422);
          expect((err as AppError).code).toBe('PAGE_OUT_OF_RANGE');
        }
      }
    });

    it('returns 400 INVALID_PAGE_SELECTION for invalid syntax', () => {
      const invalidInputs = [
        '',
        '   ',
        'abc',
        '0',
        '-3',
        '2-',
        '5-2',
        '1,,2',
        '1-2-3',
        '[]',
        '[0]',
        '[1.5]',
        '["1"]',
        '[true]',
        '[1, 2',
        '{}',
        '9007199254740992',
      ];

      for (const input of invalidInputs) {
        try {
          parsePageSelection(input, 10);
          expect.unreachable(`Expected "${input}" to throw INVALID_PAGE_SELECTION`);
        } catch (err) {
          expect(err).toBeInstanceOf(AppError);
          expect((err as AppError).statusCode).toBe(400);
          expect((err as AppError).code).toBe('INVALID_PAGE_SELECTION');
        }
      }
    });

    it('validates syntax across all tokens before range bounds checking', () => {
      try {
        parsePageSelection('99, abc', 5);
        expect.unreachable('Expected syntax error');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(400);
        expect((err as AppError).code).toBe('INVALID_PAGE_SELECTION');
      }
    });

    it('parses tokens accurately without expanding', () => {
      expect(parsePageSelectionTokens('4, 1-3')).toEqual([
        { type: 'single', page: 4 },
        { type: 'range', start: 1, end: 3 },
      ]);
    });
  });

  describe('sanitizeOutputFileName', () => {
    it('strips directory traversal and unsafe characters', () => {
      expect(sanitizeOutputFileName('../../etc/passwd')).toBe('passwd.pdf');
      expect(sanitizeOutputFileName('C:\\fakepath\\my report (v1).PDF')).toBe(
        'my-report--v1-.pdf',
      );
      expect(sanitizeOutputFileName('...---annual_summary.pdf')).toBe('annual_summary.pdf');
    });

    it('falls back to sanitized original filename or extracted.pdf when empty', () => {
      expect(sanitizeOutputFileName(undefined, 'quarterly report.pdf')).toBe(
        'quarterly-report-extracted.pdf',
      );
      expect(sanitizeOutputFileName('...---.pdf', 'source doc.pdf')).toBe(
        'source-doc-extracted.pdf',
      );
      expect(sanitizeOutputFileName('...---.pdf', '...')).toBe('extracted.pdf');
      expect(sanitizeOutputFileName()).toBe('extracted.pdf');
    });

    it('caps stem length at 100 characters', () => {
      const longStem = 'a'.repeat(150);
      const sanitized = sanitizeOutputFileName(`${longStem}.pdf`);
      expect(sanitized).toBe(`${'a'.repeat(100)}.pdf`);
    });
  });
});
