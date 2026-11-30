import type { DateFormat, IsoDate } from '@savora/finance-models';

export const DATE_FORMATS: readonly DateFormat[] = ['YMD', 'MDY', 'DMY'];

export const DATE_FORMAT_LABELS: Record<DateFormat, string> = {
  YMD: 'Year-Month-Day (2026-11-25)',
  MDY: 'Month/Day/Year (11/25/2026)',
  DMY: 'Day/Month/Year (25/11/2026)',
};

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

/**
 * Parses a bank date string in the given format into `YYYY-MM-DD`, or returns `null`.
 * Accepts `-`, `/`, and `.` as separators, 2-digit years (→ 20xx), and a trailing time part.
 * Rejects impossible dates such as 2026-02-30.
 */
export function parseDate(value: string, format: DateFormat): IsoDate | null {
  const datePart = value.trim().split(/[T\s]/)[0] ?? '';
  const parts = datePart.split(/[-/.]/);
  if (parts.length !== 3 || !parts.every((p) => /^\d{1,4}$/.test(p))) return null;
  const [a, b, c] = parts.map(Number) as [number, number, number];

  let year: number;
  let month: number;
  let day: number;
  switch (format) {
    case 'YMD':
      if (parts[0]!.length !== 4) return null;
      [year, month, day] = [a, b, c];
      break;
    case 'MDY':
      [month, day, year] = [a, b, c];
      break;
    case 'DMY':
      [day, month, year] = [a, b, c];
      break;
  }
  if (format !== 'YMD') {
    const yearDigits = parts[2]!.length;
    if (yearDigits === 2) year += 2000;
    else if (yearDigits !== 4) return null;
  }

  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Formats that read the most samples, provided they read at least `minRatio` of the non-empty
 * ones. More than one result means the order is ambiguous (e.g. 01/02/2026) and the user decides.
 */
export function detectDateFormats(samples: readonly string[], minRatio = 0): DateFormat[] {
  const values = samples.filter((s) => s.trim() !== '');
  if (values.length === 0) return [];
  const counts = DATE_FORMATS.map((format) => ({
    format,
    count: values.filter((v) => parseDate(v, format) !== null).length,
  }));
  const best = Math.max(...counts.map((c) => c.count));
  if (best === 0 || best / values.length < minRatio) return [];
  return counts.filter((c) => c.count === best).map((c) => c.format);
}
