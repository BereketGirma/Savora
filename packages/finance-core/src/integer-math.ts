import type { MinorUnits } from '@savora/finance-models';
import { assertMinorUnits } from './money';

function assertPositiveDivisor(divisor: number): void {
  if (!Number.isSafeInteger(divisor) || divisor <= 0) {
    throw new RangeError(`Divisor must be a positive integer, received ${divisor}`);
  }
}

// Both helpers use the remainder operator, which is exact for safe integers, so no result
// depends on floating-point division.

/** Integer division rounding half away from zero: roundDiv(5, 2) → 3, roundDiv(-5, 2) → -3. */
export function roundDiv(value: MinorUnits, divisor: number): MinorUnits {
  assertMinorUnits(value);
  assertPositiveDivisor(divisor);
  const magnitude = Math.abs(value);
  const remainder = magnitude % divisor;
  const quotient = (magnitude - remainder) / divisor + (remainder * 2 >= divisor ? 1 : 0);
  return value < 0 ? -quotient : quotient;
}

/**
 * Integer division rounding up, for amounts that must be *at least* enough:
 * splitting $1,000.00 over 3 months needs $333.34/month, not $333.33.
 */
export function ceilDiv(value: MinorUnits, divisor: number): MinorUnits {
  assertMinorUnits(value);
  assertPositiveDivisor(divisor);
  const remainder = value % divisor;
  const truncated = (value - remainder) / divisor;
  return remainder > 0 ? truncated + 1 : truncated;
}
