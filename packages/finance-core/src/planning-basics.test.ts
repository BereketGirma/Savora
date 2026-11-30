import { describe, expect, it } from 'vitest';
import { allocateSurplus } from './allocation';
import { applyWhatIf, computeBaseline, selectBaselineMonths } from './baseline';
import { addMonths, contributionMonths, monthsBetween } from './calendar';
import type { CashFlowEntry } from './cash-flow';
import { ceilDiv, roundDiv } from './integer-math';

describe('integer math', () => {
  it.each([
    [5, 2, 3],
    [-5, 2, -3],
    [4, 3, 1],
    [5, 3, 2],
    [0, 7, 0],
    [Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER],
  ])('roundDiv(%d, %d) = %d', (value, divisor, expected) => {
    expect(roundDiv(value, divisor)).toBe(expected);
  });

  it.each([
    [100_000, 3, 33_334],
    [99, 3, 33],
    [1, 12, 1],
    [0, 5, 0],
    [-7, 2, -3],
  ])('ceilDiv(%d, %d) = %d', (value, divisor, expected) => {
    expect(ceilDiv(value, divisor)).toBe(expected);
  });

  it('rejects bad divisors and fractional values', () => {
    expect(() => ceilDiv(10, 0)).toThrow(RangeError);
    expect(() => roundDiv(1.5, 2)).toThrow(RangeError);
  });
});

describe('calendar', () => {
  it('adds and diffs months across years', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthsBetween('2026-11', '2027-11')).toBe(12);
  });

  it('counts monthly contributions before a deadline', () => {
    expect(contributionMonths('2026-11-30', '2027-11-30')).toBe(12);
    expect(contributionMonths('2026-11-30', '2027-11-15')).toBe(11);
    expect(contributionMonths('2026-11-15', '2026-11-30')).toBe(0);
    expect(contributionMonths('2026-11-15', '2026-10-01')).toBe(0);
  });
});

describe('selectBaselineMonths', () => {
  it('uses up to N completed months, excluding the current month', () => {
    expect(
      selectBaselineMonths(['2026-08', '2026-09', '2026-10', '2026-11', '2026-07'], '2026-11'),
    ).toEqual({
      months: ['2026-08', '2026-09', '2026-10'],
      isPartial: false,
    });
  });

  it('falls back to the partial current month only when nothing else exists', () => {
    expect(selectBaselineMonths(['2026-11'], '2026-11')).toEqual({
      months: ['2026-11'],
      isPartial: true,
    });
    expect(selectBaselineMonths([], '2026-11')).toEqual({ months: [], isPartial: true });
  });
});

function entry(
  date: string,
  amountMinor: number,
  categoryId: string | null,
  transferGroupId: string | null = null,
): CashFlowEntry {
  return { date, amountMinor, categoryId, currency: 'USD', transferGroupId };
}

describe('computeBaseline', () => {
  const entries = [
    entry('2026-09-01', 320_000, 'salary'),
    entry('2026-09-03', -140_000, 'rent'),
    entry('2026-09-10', -10_000, 'dining'),
    entry('2026-10-01', 320_000, 'salary'),
    entry('2026-10-03', -140_000, 'rent'),
    entry('2026-10-10', -20_001, 'dining'),
    entry('2026-10-11', -1_000, null),
    entry('2026-10-12', -50_000, 'transfer', 'g1'),
    entry('2026-08-01', 999_999, 'salary'), // outside the window
  ];
  const baseline = computeBaseline(
    entries,
    { months: ['2026-09', '2026-10'], isPartial: false },
    'USD',
  );

  it('averages income, expenses, and categories over the window, excluding transfers', () => {
    expect(baseline).toMatchObject({
      averageIncomeMinor: 320_000,
      averageExpensesMinor: 155_501, // (150000 + 161001) / 2 = 155500.5 → rounds half up
      averageSurplusMinor: 164_499,
      uncategorizedSpendMinor: 500,
      categories: [
        { categoryId: 'rent', averageSpendMinor: 140_000 },
        { categoryId: 'dining', averageSpendMinor: 15_001 },
      ],
    });
  });

  it('applies what-if changes to income and categories without drifting totals', () => {
    expect(applyWhatIf(baseline, {})).toEqual(baseline);
    const changed = applyWhatIf(baseline, {
      incomeDeltaMinor: -20_000,
      categoryDeltasMinor: { rent: 10_000, dining: -99_999, pets: 5_000 },
    });
    expect(changed.averageIncomeMinor).toBe(300_000);
    expect(changed.categories).toEqual([
      { categoryId: 'rent', averageSpendMinor: 150_000, irregular: false },
      { categoryId: 'pets', averageSpendMinor: 5_000, irregular: false },
    ]);
    // +10000 rent, −15001 dining (clamped at zero), +5000 pets
    expect(changed.averageExpensesMinor).toBe(155_501 + 10_000 - 15_001 + 5_000);
    expect(changed.averageSurplusMinor).toBe(
      changed.averageIncomeMinor - changed.averageExpensesMinor,
    );
  });
});

describe('allocateSurplus', () => {
  it('funds goals by priority, then deadline', () => {
    const result = allocateSurplus(50_000, [
      { id: 'vacation', priority: 'low', deadline: '2027-06-01', neededMonthlyMinor: 20_000 },
      { id: 'car', priority: 'medium', deadline: '2027-01-01', neededMonthlyMinor: 25_000 },
      { id: 'emergency', priority: 'high', deadline: null, neededMonthlyMinor: 15_000 },
      { id: 'laptop', priority: 'medium', deadline: '2026-12-31', neededMonthlyMinor: 5_000 },
    ]);
    expect(result.allocations.map((a) => [a.id, a.allocatedMinor, a.fullyFunded])).toEqual([
      ['emergency', 15_000, true],
      ['laptop', 5_000, true],
      ['car', 25_000, true],
      ['vacation', 5_000, false],
    ]);
    expect(result.unallocatedMinor).toBe(0);
  });

  it('allocates nothing from a negative surplus', () => {
    const result = allocateSurplus(-100, [
      { id: 'a', priority: 'high', deadline: null, neededMonthlyMinor: 10 },
    ]);
    expect(result.allocations[0]).toMatchObject({ allocatedMinor: 0, fullyFunded: false });
  });
});
