import { describe, expect, it } from 'vitest';
import { CSV_LIMITS, detectDelimiter, parseCsv } from './csv-parser';

function fields(text: string) {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(result.error);
  return result.value.rows.map((row) => row.fields);
}

describe('parseCsv', () => {
  it('parses simple rows with CRLF, LF, and a trailing newline', () => {
    expect(fields('a,b\r\n1,2\n3,4\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('handles quoted delimiters, newlines, and escaped quotes', () => {
    expect(fields('date,desc\n2026-11-01,"Pay, ""Bonus""\nNovember"')).toEqual([
      ['date', 'desc'],
      ['2026-11-01', 'Pay, "Bonus"\nNovember'],
    ]);
  });

  it('reports the starting line of multi-line rows', () => {
    const result = parseCsv('h1,h2\n"multi\nline",x\nlast,y');
    expect(result.ok && result.value.rows.map((r) => r.lineNumber)).toEqual([1, 2, 4]);
  });

  it('strips a UTF-8 BOM, blank lines, and control characters', () => {
    expect(fields('﻿a,b\n\n , \nx\u0007y,z')).toEqual([
      ['a', 'b'],
      ['xy', 'z'],
    ]);
  });

  it('keeps stray quotes inside unquoted fields literally', () => {
    expect(fields('5" screen,1')).toEqual([['5" screen', '1']]);
  });

  it('fails on an unterminated quote with the line number', () => {
    expect(parseCsv('a,b\n1,"oops\n2,3')).toEqual({
      ok: false,
      error: 'Line 2: a quoted value is never closed',
    });
  });

  it('fails on empty input', () => {
    expect(parseCsv('\n\n').ok).toBe(false);
  });

  it('enforces size, column, and field limits', () => {
    expect(parseCsv('x'.repeat(CSV_LIMITS.maxBytes + 1)).ok).toBe(false);
    expect(
      parseCsv(Array.from({ length: CSV_LIMITS.maxColumns + 1 }, () => 'a').join(',')).ok,
    ).toBe(false);
    expect(parseCsv(`a,${'x'.repeat(CSV_LIMITS.maxFieldLength + 1)}`).ok).toBe(false);
  });

  it('enforces the row limit', () => {
    const text = Array.from({ length: CSV_LIMITS.maxRows + 1 }, (_, i) => `${i},x`).join('\n');
    const result = parseCsv(text);
    expect(result.ok).toBe(false);
  });
});

describe('detectDelimiter', () => {
  it.each([
    ['a,b,c\n1,2,3', ','],
    ['a;b;c\n1,5;2;3', ';'],
    ['a\tb\n1\t2', '\t'],
    ['a|b\n1|2', '|'],
    ['"x,y";b\n1;2', ';'],
  ] as const)('detects %j', (text, expected) => {
    expect(detectDelimiter(text)).toBe(expected);
  });
});
