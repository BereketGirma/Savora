import { describe, expect, it } from 'vitest';
import { computeBaseline, detectIrregularSpending, selectBaselineMonths } from './baseline';
import { addMonths } from './calendar';
import type { CashFlowEntry } from './cash-flow';

function entry(date: string, amountMinor: number, categoryId: string | null): CashFlowEntry {
  return { date, amountMinor, categoryId, currency: 'USD', transferGroupId: null };
}

/** Twelve months, Dec 2025 – Nov 2026 (completed months before Dec 2026). */
const lookback = Array.from({ length: 12 }, (_, i) => addMonths('2025-12', i));

/** Salary and rent every month; car insurance once a year; gifts twice a year. */
function history(): CashFlowEntry[] {
  const entries: CashFlowEntry[] = [];
  for (const month of lookback) {
    entries.push(entry(`${month}-01`, 300_000, 'salary'));
    entries.push(entry(`${month}-02`, -120_000, 'rent'));
  }
  entries.push(entry('2026-03-15', -120_000, 'insurance')); // $1,200 annual premium
  entries.push(entry('2025-12-20', -30_000, 'gifts'));
  entries.push(entry('2026-10-20', -18_000, 'gifts')); // falls inside the recent window
  return entries;
}

describe('detectIrregularSpending', () => {
  it('smooths annual and occasional spending across the lookback', () => {
    expect(detectIrregularSpending(history(), lookback, 'USD')).toEqual([
      { categoryId: 'gifts', monthlyMinor: 4_000, activeMonths: 2, lookbackMonths: 12 },
      { categoryId: 'insurance', monthlyMinor: 10_000, activeMonths: 1, lookbackMonths: 12 },
    ]);
  });

  it('needs at least six months of history', () => {
    expect(detectIrregularSpending(history(), lookback.slice(-5), 'USD')).toEqual([]);
  });

  it('treats a new expense present in every recent month as ongoing', () => {
    const entries = [
      ...history(),
      entry('2026-09-05', -1_500, 'streaming'),
      entry('2026-10-05', -1_500, 'streaming'),
      entry('2026-11-05', -1_500, 'streaming'),
    ];
    const recent = ['2026-09', '2026-10', '2026-11'];
    const ids = detectIrregularSpending(entries, lookback, 'USD', recent).map((i) => i.categoryId);
    expect(ids).not.toContain('streaming');
    expect(ids).toContain('insurance');
  });
});

describe('computeBaseline with a lookback', () => {
  const recent = selectBaselineMonths(lookback, '2026-12');
  const months12 = selectBaselineMonths(lookback, '2026-12', 12).months;

  it('replaces recent averages of irregular categories with monthly set-asides', () => {
    const plain = computeBaseline(history(), recent, 'USD');
    const smoothed = computeBaseline(history(), recent, 'USD', { lookbackMonths: months12 });

    // Without smoothing: insurance is invisible; gifts are $180 ÷ 3 = $60/month.
    expect(plain.categories.map((c) => [c.categoryId, c.averageSpendMinor, c.irregular])).toEqual([
      ['rent', 120_000, false],
      ['gifts', 6_000, false],
    ]);
    // With smoothing: insurance $100/month and gifts $40/month are set aside.
    expect(
      smoothed.categories.map((c) => [c.categoryId, c.averageSpendMinor, c.irregular]),
    ).toEqual([
      ['rent', 120_000, false],
      ['insurance', 10_000, true],
      ['gifts', 4_000, true],
    ]);
    // Expenses shift by exactly (+100 insurance) + (−20 gifts).
    expect(smoothed.averageExpensesMinor).toBe(plain.averageExpensesMinor + 10_000 - 2_000);
    expect(smoothed.averageSurplusMinor).toBe(
      smoothed.averageIncomeMinor - smoothed.averageExpensesMinor,
    );
  });

  it('is unchanged when there is no irregular spending', () => {
    const regular = history().filter((e) => e.categoryId === 'salary' || e.categoryId === 'rent');
    expect(computeBaseline(regular, recent, 'USD', { lookbackMonths: months12 })).toEqual(
      computeBaseline(regular, recent, 'USD'),
    );
  });
});
