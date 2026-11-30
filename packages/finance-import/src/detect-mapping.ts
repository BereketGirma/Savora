import { parseAmountToMinor } from '@savora/finance-core';
import type {
  AmountMapping,
  CsvColumnMapping,
  DateFormat,
  DecimalSeparator,
} from '@savora/finance-models';
import { DATE_FORMATS, detectDateFormats, parseDate } from './dates';

const HEADER_PATTERNS = {
  date: /^(transaction |posted |posting |booking |value )?date$|^date posted$|^posted$/,
  description:
    /^(description|payee|memo|details|narrative|name|transaction|merchant|reference description)$/,
  amount: /^(amount|value|transaction amount|amount \(\w+\))$/,
  debit: /^(debit|debits|withdrawal|withdrawals|money out|paid out|outflow|debit amount)$/,
  credit: /^(credit|credits|deposit|deposits|money in|paid in|inflow|credit amount)$/,
  externalId: /^(id|transaction id|reference|ref|fitid|reference number)$/,
} as const;

const SAMPLE_SIZE = 50;
/** Share of values that must be dates for an unlabeled column to be treated as the date column. */
const CONTENT_DATE_RATIO = 0.8;

export interface MappingDetection {
  /** Best-guess mapping, or `null` if required columns could not be identified. */
  mapping: CsvColumnMapping | null;
  /** Column labels for the mapping UI: header names, or "Column 1", "Column 2", ... */
  columnLabels: string[];
  /** All date formats consistent with the data. Length > 1 means the format is ambiguous. */
  dateFormatCandidates: DateFormat[];
  /** Human-readable notes about uncertain guesses. */
  warnings: string[];
}

function looksLikeData(row: readonly string[]): boolean {
  return row.some(
    (value) =>
      DATE_FORMATS.some((format) => parseDate(value, format) !== null) ||
      /^\s*[-−(]?[$€£]?\d/.test(value),
  );
}

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_\s]+/g, ' ')
    .trim();
}

/** Stable signature of a header row, used to recognize files from the same export format. */
export function headerSignature(headerRow: readonly string[]): string {
  return headerRow.map(normalizeHeader).join('|');
}

function columnValues(rows: readonly string[][], column: number): string[] {
  return rows.slice(0, SAMPLE_SIZE).map((row) => row[column] ?? '');
}

function isAmountColumn(values: readonly string[], decimalSeparator: DecimalSeparator): boolean {
  const nonEmpty = values.filter((v) => v.trim() !== '');
  return (
    nonEmpty.length > 0 &&
    nonEmpty.every((v) => parseAmountToMinor(v, 'USD', { decimalSeparator }).ok) &&
    nonEmpty.some((v) => /\d/.test(v))
  );
}

function detectDecimalSeparator(rows: readonly string[][], columns: number): DecimalSeparator {
  // Comma decimals look like "12,34" (exactly 1–2 digits after the last comma, no dot after it).
  let comma = 0;
  let dot = 0;
  for (const row of rows.slice(0, SAMPLE_SIZE)) {
    for (let c = 0; c < columns; c += 1) {
      const v = row[c] ?? '';
      if (/^[-−(]?[^\d]*\d{1,3}(\.\d{3})*,\d{1,2}\)?[^\d]*$/.test(v.trim())) comma += 1;
      else if (/^[-−(]?[^\d]*\d[\d,]*\.\d{1,2}\)?[^\d]*$/.test(v.trim())) dot += 1;
    }
  }
  return comma > dot ? ',' : '.';
}

/** Infers a column mapping from headers first, then from the shape of the data. */
export function detectMapping(allRows: readonly string[][]): MappingDetection {
  const warnings: string[] = [];
  const columns = Math.max(0, ...allRows.slice(0, SAMPLE_SIZE).map((r) => r.length));
  const first = allRows[0] ?? [];
  const headers = first.map(normalizeHeader);

  const findHeader = (pattern: RegExp) => headers.findIndex((h) => pattern.test(h));
  const headerMatches = {
    date: findHeader(HEADER_PATTERNS.date),
    description: findHeader(HEADER_PATTERNS.description),
    amount: findHeader(HEADER_PATTERNS.amount),
    debit: findHeader(HEADER_PATTERNS.debit),
    credit: findHeader(HEADER_PATTERNS.credit),
    externalId: findHeader(HEADER_PATTERNS.externalId),
  };

  // A header row names columns: it matches known header names, or (unlike the next row) it holds
  // no dates or numbers.
  const hasHeaderRow =
    Object.values(headerMatches).some((index) => index >= 0) ||
    (allRows.length > 1 && !looksLikeData(first) && looksLikeData(allRows[1] ?? []));
  const dataRows = hasHeaderRow ? allRows.slice(1) : allRows;
  const decimalSeparator = detectDecimalSeparator(dataRows, columns);

  const columnLabels = Array.from({ length: columns }, (_, i) =>
    hasHeaderRow && first[i] ? first[i]! : `Column ${i + 1}`,
  );

  // Date column: header match, else the first column whose values all parse as dates.
  let dateColumn = headerMatches.date;
  if (dateColumn < 0) {
    dateColumn =
      Array.from({ length: columns }, (_, i) => i).find(
        (i) => detectDateFormats(columnValues(dataRows, i), CONTENT_DATE_RATIO).length > 0,
      ) ?? -1;
  }
  const dateFormatCandidates =
    dateColumn >= 0 ? detectDateFormats(columnValues(dataRows, dateColumn)) : [];
  if (dateFormatCandidates.length > 1) {
    warnings.push(
      `Dates could be read as ${dateFormatCandidates.join(' or ')}. Check the date format.`,
    );
  }

  // Amount: a single amount column, else debit/credit pair, else the last numeric column.
  let amount: AmountMapping | null = null;
  if (headerMatches.amount >= 0) {
    amount = { kind: 'signed', column: headerMatches.amount, invert: false };
  } else if (headerMatches.debit >= 0 && headerMatches.credit >= 0) {
    amount = {
      kind: 'split',
      debitColumn: headerMatches.debit,
      creditColumn: headerMatches.credit,
    };
  } else {
    for (let i = columns - 1; i >= 0; i -= 1) {
      if (i !== dateColumn && isAmountColumn(columnValues(dataRows, i), decimalSeparator)) {
        amount = { kind: 'signed', column: i, invert: false };
        warnings.push(`Guessed "${columnLabels[i]}" as the amount column.`);
        break;
      }
    }
  }

  // Description: header match, else the widest text column that isn't already used.
  let descriptionColumn = headerMatches.description;
  if (descriptionColumn < 0) {
    const used = new Set([dateColumn, ...(amount ? amountColumns(amount) : [])]);
    let widest = -1;
    let widestLength = 0;
    for (let i = 0; i < columns; i += 1) {
      if (used.has(i)) continue;
      const length = columnValues(dataRows, i).reduce((sum, v) => sum + v.length, 0);
      if (length > widestLength) {
        widest = i;
        widestLength = length;
      }
    }
    descriptionColumn = widest;
    if (widest >= 0) warnings.push(`Guessed "${columnLabels[widest]}" as the description column.`);
  }

  const dateFormat = dateFormatCandidates[0];
  const mapping: CsvColumnMapping | null =
    dateColumn >= 0 && descriptionColumn >= 0 && amount && dateFormat
      ? {
          hasHeaderRow,
          dateColumn,
          dateFormat,
          descriptionColumn,
          amount,
          decimalSeparator,
          externalIdColumn: headerMatches.externalId >= 0 ? headerMatches.externalId : null,
        }
      : null;
  if (!mapping) warnings.push('Some required columns could not be identified. Map them manually.');

  return { mapping, columnLabels, dateFormatCandidates, warnings };
}

export function amountColumns(amount: AmountMapping): number[] {
  return amount.kind === 'signed' ? [amount.column] : [amount.debitColumn, amount.creditColumn];
}
