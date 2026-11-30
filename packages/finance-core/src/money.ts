import type { CurrencyCode, MinorUnits } from '@savora/finance-models';

/** Throws if `value` is not a safe integer. All money arithmetic must go through these checks. */
export function assertMinorUnits(value: number, label = 'amount'): asserts value is MinorUnits {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer in minor units, received ${value}`);
  }
}

export function addMinor(a: MinorUnits, b: MinorUnits): MinorUnits {
  assertMinorUnits(a);
  assertMinorUnits(b);
  const result = a + b;
  assertMinorUnits(result, 'sum');
  return result;
}

export function sumMinor(values: readonly MinorUnits[]): MinorUnits {
  return values.reduce<MinorUnits>((total, value) => addMinor(total, value), 0);
}

/** Number of minor-unit digits for a currency, e.g. 2 for USD, 0 for JPY. */
export function currencyFractionDigits(currency: CurrencyCode): number {
  return (
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

export interface FormatMoneyOptions {
  locale?: string;
  /** `exceptZero` is useful for signed deltas such as "+$250.00". */
  signDisplay?: 'auto' | 'always' | 'exceptZero' | 'never';
}

/**
 * Formats an integer minor-unit amount for display.
 * Conversion to a fractional number happens only here, at the presentation boundary;
 * it is never used for further arithmetic.
 */
export function formatMoney(
  amountMinor: MinorUnits,
  currency: CurrencyCode,
  { locale = 'en-US', signDisplay = 'auto' }: FormatMoneyOptions = {},
): string {
  assertMinorUnits(amountMinor);
  const digits = currencyFractionDigits(currency);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    signDisplay,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / 10 ** digits);
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface ParseAmountOptions {
  /** Decimal separator used in the input. The other of `.`/`,` is treated as a thousands separator. */
  decimalSeparator?: '.' | ',';
}

/**
 * Parses a human- or bank-formatted decimal string into integer minor units **without** floating
 * point: "1,234.56" → 123456, "(12.00)" → -1200, "-$5" → -500, "1.234,5" (comma decimal) → 123450.
 * Rejects ambiguous or lossy input (too many fraction digits) instead of rounding silently.
 */
export function parseAmountToMinor(
  input: string,
  currency: CurrencyCode,
  { decimalSeparator = '.' }: ParseAmountOptions = {},
): ParseResult<MinorUnits> {
  let text = input.trim();
  if (text === '') return { ok: false, error: 'Amount is empty' };

  // Strip currency symbols/codes ("$", "€", "USD") but keep signs, digits, and separators.
  const stripSymbols = (value: string) =>
    value
      .replace(/^[^\d.,\-−+(]+/, '')
      .replace(/[^\d.,\-−+)]+$/, '')
      .trim();
  const invalidSign = { ok: false, error: `"${input}" has an invalid sign` } as const;

  text = stripSymbols(text);
  const parenthesized = text.startsWith('(') && text.endsWith(')');
  let negative = parenthesized;
  if (parenthesized) text = stripSymbols(text.slice(1, -1));

  let signs = 0;
  if (/^[-−+]/.test(text)) {
    signs += 1;
    if (text[0] !== '+') negative = !negative;
    text = stripSymbols(text.slice(1));
  }
  if (/[-−]$/.test(text)) {
    signs += 1;
    negative = !negative;
    text = stripSymbols(text.slice(0, -1));
  }
  // At most one way of expressing a sign: "--5", "(-5)", "-5-" are rejected as ambiguous.
  if (signs > 1 || (parenthesized && signs > 0)) return invalidSign;

  const thousandsSeparator = decimalSeparator === '.' ? ',' : '.';
  text = text.replace(/[\s\u00a0'’]/g, '');
  const invalid = { ok: false, error: `"${input}" is not a valid amount` } as const;

  const [wholeRaw = '', fraction = '', ...extra] = text.split(decimalSeparator);
  if (extra.length > 0 || !/^\d*$/.test(fraction)) return invalid;

  // Thousands groups must be well-formed ("1,234,567"), so "12.34" read with a comma decimal
  // separator is rejected rather than silently becoming 1234.
  const groups = wholeRaw.split(thousandsSeparator);
  if (!groups.every((group) => /^\d*$/.test(group))) return invalid;
  if (
    groups.length > 1 &&
    (groups[0] === '' || groups[0]!.length > 3 || groups.slice(1).some((g) => g.length !== 3))
  ) {
    return { ok: false, error: `"${input}" has an unexpected digit grouping` };
  }
  const whole = groups.join('');
  if (whole === '' && fraction === '') return { ok: false, error: `"${input}" has no digits` };

  const digits = currencyFractionDigits(currency);
  if (fraction.length > digits) {
    return {
      ok: false,
      error: `"${input}" has more than ${digits} decimal place${digits === 1 ? '' : 's'}`,
    };
  }

  const minorDigits = `${whole}${fraction.padEnd(digits, '0')}`.replace(/^0+(?=\d)/, '');
  const value = Number(minorDigits);
  if (!Number.isSafeInteger(value)) return { ok: false, error: `"${input}" is too large` };
  return { ok: true, value: negative && value !== 0 ? -value : value };
}

/** Formats minor units as a plain editable decimal string (no symbol, no grouping): -1234 → "-12.34". */
export function minorToDecimalString(amountMinor: MinorUnits, currency: CurrencyCode): string {
  assertMinorUnits(amountMinor);
  const digits = currencyFractionDigits(currency);
  const sign = amountMinor < 0 ? '-' : '';
  const abs = Math.abs(amountMinor)
    .toString()
    .padStart(digits + 1, '0');
  if (digits === 0) return `${sign}${abs}`;
  return `${sign}${abs.slice(0, -digits)}.${abs.slice(-digits)}`;
}
