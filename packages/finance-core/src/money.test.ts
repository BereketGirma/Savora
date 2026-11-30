import { describe, expect, it } from 'vitest';
import { addMinor, assertMinorUnits, currencyFractionDigits, formatMoney, sumMinor } from './money';

describe('assertMinorUnits', () => {
  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])('rejects %s', (value) => {
    expect(() => assertMinorUnits(value)).toThrow(RangeError);
  });
});

describe('sumMinor', () => {
  it('sums integer minor units exactly where floating-point major units would drift', () => {
    // 0.1 + 0.2 !== 0.3 in floating point; 10 + 20 === 30 in minor units.
    expect(sumMinor([10, 20])).toBe(30);
    expect(sumMinor(Array.from({ length: 1_000 }, () => 1))).toBe(1_000);
  });

  it('returns 0 for an empty list', () => {
    expect(sumMinor([])).toBe(0);
  });

  it('throws instead of silently losing precision on overflow', () => {
    expect(() => addMinor(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
  });
});

describe('currencyFractionDigits', () => {
  it('uses ISO 4217 minor-unit digits', () => {
    expect(currencyFractionDigits('USD')).toBe(2);
    expect(currencyFractionDigits('JPY')).toBe(0);
    expect(currencyFractionDigits('BHD')).toBe(3);
  });
});

describe('formatMoney', () => {
  it('formats minor units as major-unit currency', () => {
    expect(formatMoney(320_000, 'USD')).toBe('$3,200.00');
    expect(formatMoney(-8_423, 'USD')).toBe('-$84.23');
    expect(formatMoney(5, 'USD')).toBe('$0.05');
  });

  it('respects zero-decimal currencies', () => {
    expect(formatMoney(1_500, 'JPY')).toBe('¥1,500');
  });

  it('supports explicit signs for deltas', () => {
    expect(formatMoney(25_000, 'USD', { signDisplay: 'exceptZero' })).toBe('+$250.00');
  });
});
