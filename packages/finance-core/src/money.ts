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
