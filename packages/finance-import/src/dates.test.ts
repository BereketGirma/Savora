import { describe, expect, it } from 'vitest';
import { detectDateFormats, parseDate } from './dates';

describe('parseDate', () => {
  it.each([
    ['2026-11-05', 'YMD', '2026-11-05'],
    ['2026-11-05T10:30:00Z', 'YMD', '2026-11-05'],
    ['2026/11/05', 'YMD', '2026-11-05'],
    ['11/05/2026', 'MDY', '2026-11-05'],
    ['1/5/26', 'MDY', '2026-01-05'],
    ['05/11/2026', 'DMY', '2026-11-05'],
    ['05.11.2026', 'DMY', '2026-11-05'],
    ['2024-02-29', 'YMD', '2024-02-29'],
  ] as const)('parses %s as %s', (value, format, expected) => {
    expect(parseDate(value, format)).toBe(expected);
  });

  it.each([
    ['2026-02-29', 'YMD'],
    ['2026-13-01', 'YMD'],
    ['13/01/2026', 'MDY'],
    ['26-11-05', 'YMD'],
    ['1850-01-01', 'YMD'],
    ['Nov 5 2026', 'MDY'],
    ['', 'YMD'],
    ['11/05/202', 'MDY'],
  ] as const)('rejects %j as %s', (value, format) => {
    expect(parseDate(value, format)).toBeNull();
  });
});

describe('detectDateFormats', () => {
  it('returns a single format when unambiguous', () => {
    expect(detectDateFormats(['11/25/2026', '12/01/2026'])).toEqual(['MDY']);
    expect(detectDateFormats(['25/11/2026', '01/12/2026'])).toEqual(['DMY']);
  });

  it('returns every candidate when ambiguous', () => {
    expect(detectDateFormats(['01/02/2026', '03/04/2026'])).toEqual(['MDY', 'DMY']);
  });

  it('ignores empty samples and returns nothing for non-dates', () => {
    expect(detectDateFormats(['', '2026-11-01'])).toEqual(['YMD']);
    expect(detectDateFormats(['2026-11-01', 'bad'], 0.8)).toEqual([]);
    expect(detectDateFormats(['hello'])).toEqual([]);
  });
});
