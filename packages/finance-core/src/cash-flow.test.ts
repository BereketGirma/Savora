import { describe, expect, it } from 'vitest';
import {
  type CashFlowEntry,
  CurrencyMismatchError,
  entriesInMonth,
  savingsRate,
  spendingByCategory,
  summarizeCashFlow,
} from './cash-flow';

function entry(
  overrides: Partial<CashFlowEntry> & Pick<CashFlowEntry, 'amountMinor'>,
): CashFlowEntry {
  return {
    currency: 'USD',
    transferGroupId: null,
    categoryId: null,
    date: '2026-11-15',
    ...overrides,
  };
}

// Mirrors the product brief: $3,200 income, $2,450 expenses.
const november: CashFlowEntry[] = [
  entry({ amountMinor: 320_000, categoryId: 'salary' }),
  entry({ amountMinor: -140_000, categoryId: 'rent' }),
  entry({ amountMinor: -45_000, categoryId: 'groceries' }),
  entry({ amountMinor: -30_000, categoryId: 'dining' }),
  entry({ amountMinor: -30_000, categoryId: 'transport' }),
  // Transfer legs to savings must not count as income or spending.
  entry({ amountMinor: -50_000, transferGroupId: 't1' }),
  entry({ amountMinor: 50_000, transferGroupId: 't1' }),
];

describe('summarizeCashFlow', () => {
  it('separates income and expenses and excludes transfers', () => {
    expect(summarizeCashFlow(november, 'USD')).toEqual({
      currency: 'USD',
      incomeMinor: 320_000,
      expensesMinor: 245_000,
      netMinor: 75_000,
    });
  });

  it('reports a negative net when spending exceeds income', () => {
    const summary = summarizeCashFlow(
      [entry({ amountMinor: 100_000 }), entry({ amountMinor: -150_050 })],
      'USD',
    );
    expect(summary.netMinor).toBe(-50_050);
  });

  it('returns zeros for no transactions', () => {
    expect(summarizeCashFlow([], 'USD')).toEqual({
      currency: 'USD',
      incomeMinor: 0,
      expensesMinor: 0,
      netMinor: 0,
    });
  });

  it('refuses to mix currencies', () => {
    expect(() => summarizeCashFlow([entry({ amountMinor: -100, currency: 'EUR' })], 'USD')).toThrow(
      CurrencyMismatchError,
    );
  });

  it('rejects fractional amounts', () => {
    expect(() => summarizeCashFlow([entry({ amountMinor: -10.5 })], 'USD')).toThrow(RangeError);
  });
});

describe('spendingByCategory', () => {
  it('returns outflow categories sorted by amount, excluding income and transfers', () => {
    expect(spendingByCategory(november, 'USD')).toEqual([
      { categoryId: 'rent', spentMinor: 140_000 },
      { categoryId: 'groceries', spentMinor: 45_000 },
      { categoryId: 'dining', spentMinor: 30_000 },
      { categoryId: 'transport', spentMinor: 30_000 },
    ]);
  });

  it('nets refunds against purchases regardless of order', () => {
    const rows = spendingByCategory(
      [
        entry({ amountMinor: 2_000, categoryId: 'shopping' }),
        entry({ amountMinor: -10_000, categoryId: 'shopping' }),
      ],
      'USD',
    );
    expect(rows).toEqual([{ categoryId: 'shopping', spentMinor: 8_000 }]);
  });

  it('groups uncategorized spending under null', () => {
    expect(spendingByCategory([entry({ amountMinor: -500 })], 'USD')).toEqual([
      { categoryId: null, spentMinor: 500 },
    ]);
  });
});

describe('entriesInMonth', () => {
  it('filters by calendar month', () => {
    const entries = [
      entry({ amountMinor: -1, date: '2026-10-31' }),
      entry({ amountMinor: -2, date: '2026-11-01' }),
      entry({ amountMinor: -3, date: '2026-11-30' }),
      entry({ amountMinor: -4, date: '2026-12-01' }),
    ];
    expect(entriesInMonth(entries, '2026-11').map((e) => e.amountMinor)).toEqual([-2, -3]);
  });
});

describe('savingsRate', () => {
  it('is net divided by income', () => {
    expect(savingsRate(summarizeCashFlow(november, 'USD'))).toBeCloseTo(0.234375);
  });

  it('is undefined (null) without income', () => {
    expect(savingsRate(summarizeCashFlow([entry({ amountMinor: -100 })], 'USD'))).toBeNull();
  });
});
