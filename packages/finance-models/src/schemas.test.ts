import { describe, expect, it } from 'vitest';
import {
  CurrencyCodeSchema,
  IsoMonthSchema,
  MinorUnitsSchema,
  SavingsGoalSchema,
  TransactionSchema,
} from './index';

const validTransaction = {
  id: '3f1c2a7e-8b4d-4c1a-9e2f-1a2b3c4d5e6f',
  accountId: '7a9b8c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  categoryId: null,
  date: '2026-11-01',
  description: 'Grocery store',
  amountMinor: -8_423,
  currency: 'USD',
  merchant: 'Grocery Store',
  source: 'manual',
  externalTransactionId: null,
  transferGroupId: null,
  createdAt: '2026-11-01T12:00:00Z',
} as const;

describe('MinorUnitsSchema', () => {
  it('accepts integers', () => {
    expect(MinorUnitsSchema.parse(-12_345)).toBe(-12_345);
  });

  it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'rejects non-safe-integer %s',
    (value) => {
      expect(MinorUnitsSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('CurrencyCodeSchema', () => {
  it.each(['usd', 'US', 'USDD', ''])('rejects %j', (value) => {
    expect(CurrencyCodeSchema.safeParse(value).success).toBe(false);
  });
});

describe('IsoMonthSchema', () => {
  it('accepts YYYY-MM and rejects invalid months', () => {
    expect(IsoMonthSchema.safeParse('2026-11').success).toBe(true);
    expect(IsoMonthSchema.safeParse('2026-13').success).toBe(false);
  });
});

describe('TransactionSchema', () => {
  it('accepts a valid transaction', () => {
    expect(TransactionSchema.parse(validTransaction)).toEqual(validTransaction);
  });

  it('rejects zero and fractional amounts', () => {
    expect(TransactionSchema.safeParse({ ...validTransaction, amountMinor: 0 }).success).toBe(
      false,
    );
    expect(TransactionSchema.safeParse({ ...validTransaction, amountMinor: 84.23 }).success).toBe(
      false,
    );
  });

  it('rejects malformed dates and unknown sources', () => {
    expect(TransactionSchema.safeParse({ ...validTransaction, date: '11/01/2026' }).success).toBe(
      false,
    );
    expect(TransactionSchema.safeParse({ ...validTransaction, source: 'ai' }).success).toBe(false);
  });

  it('strips unknown keys from untrusted input', () => {
    const parsed = TransactionSchema.parse({ ...validTransaction, injected: 'x' });
    expect(parsed).not.toHaveProperty('injected');
  });
});

describe('SavingsGoalSchema', () => {
  const goal = {
    id: '0b6f4c1e-2d3a-4b5c-8d7e-9f0a1b2c3d4e',
    name: 'Emergency Fund',
    targetAmountMinor: 500_000,
    currentAmountMinor: 100_000,
    currency: 'USD',
    deadline: '2027-11-30',
    priority: 'high',
    monthlyContributionMinor: null,
    linkedAccountId: null,
    createdAt: '2026-11-30T09:00:00-05:00',
  } as const;

  it('accepts a valid goal', () => {
    expect(SavingsGoalSchema.safeParse(goal).success).toBe(true);
  });

  it('requires a positive target and non-negative current amount', () => {
    expect(SavingsGoalSchema.safeParse({ ...goal, targetAmountMinor: 0 }).success).toBe(false);
    expect(SavingsGoalSchema.safeParse({ ...goal, currentAmountMinor: -1 }).success).toBe(false);
  });
});
