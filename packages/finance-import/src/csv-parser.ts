import type { ParseResult } from '@savora/finance-core';

/** Hard limits that protect the app from oversized or hostile files. */
export const CSV_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxRows: 20_000,
  maxColumns: 100,
  maxFieldLength: 2_000,
} as const;

export type CsvDelimiter = ',' | ';' | '\t' | '|';
const DELIMITERS: readonly CsvDelimiter[] = [',', ';', '\t', '|'];

export interface ParsedCsv {
  delimiter: CsvDelimiter;
  /** Non-empty rows. Each row keeps its 1-based line number in the source file. */
  rows: { lineNumber: number; fields: string[] }[];
}

/** Picks the delimiter that splits the first lines into the most consistent, widest columns. */
export function detectDelimiter(text: string): CsvDelimiter {
  const sample = text.split(/\r\n|\n|\r/, 10).filter((line) => line.trim() !== '');
  let best: CsvDelimiter = ',';
  let bestScore = 0;
  for (const delimiter of DELIMITERS) {
    const counts = sample.map((line) => countOutsideQuotes(line, delimiter));
    const first = counts[0] ?? 0;
    if (first === 0) continue;
    const consistent = counts.filter((count) => count === first).length;
    const score = consistent * 100 + first;
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

function countOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (const char of line) {
    if (char === '"') inQuotes = !inQuotes;
    else if (char === delimiter && !inQuotes) count += 1;
  }
  return count;
}

/**
 * RFC 4180 CSV parser: quoted fields may contain delimiters, newlines, and `""` escapes.
 * Fails with a descriptive error instead of guessing when the file is malformed or exceeds
 * {@link CSV_LIMITS}. Control characters are removed from field values.
 */
export function parseCsv(input: string, delimiter?: CsvDelimiter): ParseResult<ParsedCsv> {
  if (input.length > CSV_LIMITS.maxBytes) {
    return { ok: false, error: 'File is larger than 5 MB' };
  }
  const text = input.startsWith('﻿') ? input.slice(1) : input;
  const sep = delimiter ?? detectDelimiter(text);

  const rows: ParsedCsv['rows'] = [];
  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;
  let quoteStartLine = 0;

  const pushField = (): string | null => {
    if (field.length > CSV_LIMITS.maxFieldLength) {
      return `Line ${rowStartLine}: a value is longer than ${CSV_LIMITS.maxFieldLength} characters`;
    }

    fields.push(field.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim());
    field = '';
    if (fields.length > CSV_LIMITS.maxColumns) {
      return `Line ${rowStartLine}: more than ${CSV_LIMITS.maxColumns} columns`;
    }
    return null;
  };
  const pushRow = (): string | null => {
    const error = pushField();
    if (error) return error;
    if (fields.some((value) => value !== '')) {
      rows.push({ lineNumber: rowStartLine, fields });
      if (rows.length > CSV_LIMITS.maxRows) {
        return `File has more than ${CSV_LIMITS.maxRows.toLocaleString('en-US')} rows`;
      }
    }
    fields = [];
    return null;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === '\n' || (char === '\r' && text[i + 1] !== '\n')) line += 1;
        field += char;
      }
      continue;
    }

    if (char === '"' && field.trim() === '') {
      field = '';
      inQuotes = true;
      quoteStartLine = line;
    } else if (char === sep) {
      const error = pushField();
      if (error) return { ok: false, error };
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      const error = pushRow();
      if (error) return { ok: false, error };
      line += 1;
      rowStartLine = line;
    } else {
      // A stray quote inside an unquoted field is kept literally (common in bank exports).
      field += char;
    }
  }

  if (inQuotes) {
    return { ok: false, error: `Line ${quoteStartLine}: a quoted value is never closed` };
  }
  const error = pushRow();
  if (error) return { ok: false, error };

  if (rows.length === 0) return { ok: false, error: 'File contains no data' };
  return { ok: true, value: { delimiter: sep, rows } };
}
