import { describe, expect, it } from 'vitest';
import { trackAdherence } from './adherence';
import type { SpendingBaseline } from './baseline';
import { generateInsights, type InsightInput } from './insights';

const baseline: SpendingBaseline = {
  currency: 'USD',
  months: ['2026-08', '2026-09', '2026-10'],
  isPartial: false,
  averageIncomeMinor: 320_000,
  averageExpensesMinor: 200_000,
  averageSurplusMinor: 120_000,
  categories: [
    { categoryId: 'rent', averageSpendMinor: 140_000, irregular: false },
    { categoryId: 'dining', averageSpendMinor: 15_000, irregular: false },
    { categoryId: 'insurance', averageSpendMinor: 10_000, irregular: true },
    { categoryId: 'coffee', averageSpendMinor: 2_000, irregular: false },
  ],
  uncategorizedSpendMinor: 30_000,
};

const categories = [
  { id: 'rent', name: 'Rent', type: 'expense', isEssential: true },
  { id: 'dining', name: 'Dining Out', type: 'expense', isEssential: false },
  { id: 'insurance', name: 'Insurance', type: 'expense', isEssential: true },
  { id: 'coffee', name: 'Coffee', type: 'expense', isEssential: false },
];

const input: InsightInput = {
  currency: 'USD',
  month: '2026-11',
  monthIsComplete: true,
  monthLabel: 'November 2026',
  monthCashFlow: {
    currency: 'USD',
    incomeMinor: 300_000,
    expensesMinor: 310_000,
    netMinor: -10_000,
  },
  monthSpending: [
    { categoryId: 'rent', spentMinor: 140_000 },
    { categoryId: 'dining', spentMinor: 21_000 }, // +$60 and +40%: flagged
    { categoryId: 'coffee', spentMinor: 3_500 }, // +75% but only +$15: not flagged
    { categoryId: 'insurance', spentMinor: 120_000 }, // irregular: never flagged
  ],
  baseline,
  categories,
  goals: [
    { id: 'g1', name: 'Vacation', status: 'out_of_reach' },
    { id: 'g2', name: 'Emergency', status: 'on_track' },
  ],
};

describe('generateInsights', () => {
  it('ranks warnings first and caps the list', () => {
    expect(generateInsights(input).map((i) => i.id)).toEqual([
      'spending_exceeds_income',
      'goal_out_of_reach:g1',
      'above_typical:dining',
    ]);
  });

  it('produces every applicable insight with honest wording', () => {
    const all = generateInsights(input, 10);
    expect(all.map((i) => i.kind)).toEqual([
      'spending_exceeds_income',
      'goal_out_of_reach',
      'above_typical',
      'uncategorized',
      'irregular_set_aside',
      'largest_flexible',
    ]);
    expect(all[0]!.detail).toBe('You spent $100.00 more than came in.');
    expect(all[2]!.detail).toBe(
      '$210.00 spent in November 2026, compared with about $150.00 in a typical month.',
    );
    expect(all[3]!.title).toBe('About 15% of spending is uncategorized');
    expect(all[4]!.title).toBe('Set aside about $100.00/month for occasional costs');
    expect(all[5]!.title).toBe('Dining Out is your largest flexible category');
  });

  it('does not judge an unfinished month as overspent, and says "so far"', () => {
    const partial = generateInsights({ ...input, monthIsComplete: false }, 10);
    expect(partial.map((i) => i.kind)).not.toContain('spending_exceeds_income');
    expect(partial.find((i) => i.kind === 'above_typical')?.detail).toContain('spent so far');
  });

  it('needs a baseline for comparisons', () => {
    const none = generateInsights(
      { ...input, baseline: null, goals: [], monthIsComplete: false },
      10,
    );
    expect(none).toEqual([]);
  });
});

describe('trackAdherence', () => {
  const planned = [
    { categoryId: 'dining', proposedMinor: 10_000 },
    { categoryId: 'shopping', proposedMinor: 4_000 },
    { categoryId: 'coffee', proposedMinor: 2_000 },
  ];
  const spending = [
    { categoryId: 'dining', spentMinor: 12_000 },
    { categoryId: 'coffee', spentMinor: 1_500 },
  ];

  it('compares a finished month with the plan', () => {
    expect(trackAdherence(planned, spending, 1)).toEqual({
      rows: [
        {
          categoryId: 'dining',
          plannedMinor: 10_000,
          spentMinor: 12_000,
          remainingMinor: -2_000,
          status: 'over',
        },
        {
          categoryId: 'coffee',
          plannedMinor: 2_000,
          spentMinor: 1_500,
          remainingMinor: 500,
          status: 'within',
        },
        {
          categoryId: 'shopping',
          plannedMinor: 4_000,
          spentMinor: 0,
          remainingMinor: 4_000,
          status: 'within',
        },
      ],
      withinCount: 2,
      overCount: 1,
    });
  });

  it('flags spending ahead of an even pace mid-month', () => {
    const report = trackAdherence(planned, spending, 0.5);
    expect(report.rows.find((r) => r.categoryId === 'coffee')?.status).toBe('ahead_of_pace');
    expect(report.rows.find((r) => r.categoryId === 'shopping')?.status).toBe('within');
  });
});
