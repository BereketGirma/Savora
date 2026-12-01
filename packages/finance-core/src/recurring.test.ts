import { describe, expect, it } from 'vitest';
import { detectRecurring, monthlyEquivalentMinor, nextOccurrence } from './recurring';

type Tx = Parameters<typeof detectRecurring>[0][number];

function tx(
  date: string,
  description: string,
  amountMinor: number,
  overrides: Partial<Tx> = {},
): Tx {
  return {
    date,
    description,
    amountMinor,
    currency: 'USD',
    accountId: 'checking',
    categoryId: null,
    transferGroupId: null,
    ...overrides,
  };
}

const TODAY = '2026-11-30';

describe('detectRecurring', () => {
  it('finds a monthly subscription despite description noise and month lengths', () => {
    const history = [
      tx('2026-07-12', 'NETFLIX.COM 866-579', -1_799, { categoryId: 'subs' }),
      tx('2026-08-12', 'Netflix.com 866-579', -1_799, { categoryId: 'subs' }),
      tx('2026-09-12', 'NETFLIX.COM', -1_799, { categoryId: 'subs' }),
      tx('2026-10-13', 'NETFLIX.COM', -1_799),
      tx('2026-11-12', 'NETFLIX.COM', -1_999, { categoryId: 'subs' }), // price increase
    ];
    const [found] = detectRecurring(history, TODAY);
    expect(found).toMatchObject({
      merchant: 'NETFLIX.COM',
      frequency: 'monthly',
      expectedAmountMinor: -1_799,
      categoryId: 'subs',
      lastDate: '2026-11-12',
      nextExpectedDate: '2026-12-12',
      occurrences: 5,
    });
    expect(found!.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('detects recurring income separately from spending at the same merchant', () => {
    const history = [
      '2026-09-05',
      '2026-09-19',
      '2026-10-03',
      '2026-10-17',
      '2026-10-31',
      '2026-11-14',
      '2026-11-28',
    ].map((date) => tx(date, 'ACME PAYROLL', 160_000));
    const [pay] = detectRecurring(history, TODAY);
    expect(pay).toMatchObject({
      frequency: 'biweekly',
      expectedAmountMinor: 160_000,
      nextExpectedDate: '2026-12-12',
    });
    expect(pay!.detectionKey).toBe('acme payroll|in|USD');
  });

  it('finds yearly payments from two occurrences', () => {
    const history = [
      tx('2025-03-15', 'State Farm', -120_000),
      tx('2026-03-14', 'State Farm', -118_000),
    ];
    expect(detectRecurring(history, TODAY)[0]).toMatchObject({
      frequency: 'yearly',
      nextExpectedDate: '2027-03-14',
    });
  });

  it('ignores irregular merchants, transfers, and too-short histories', () => {
    const history = [
      // Grocery trips at random intervals
      tx('2026-09-01', 'Fresh Market', -8_000),
      tx('2026-09-04', 'Fresh Market', -12_000),
      tx('2026-09-19', 'Fresh Market', -6_500),
      tx('2026-10-27', 'Fresh Market', -9_900),
      // Monthly transfer to savings
      ...['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01'].map((d) =>
        tx(d, 'Transfer to Savings', -50_000, { transferGroupId: d }),
      ),
      // Only two monthly occurrences
      tx('2026-10-05', 'Gym', -4_000),
      tx('2026-11-05', 'Gym', -4_000),
    ];
    expect(detectRecurring(history, TODAY)).toEqual([]);
  });

  it('drops payments that have stopped', () => {
    const history = ['2026-01-10', '2026-02-10', '2026-03-10', '2026-04-10'].map((d) =>
      tx(d, 'Old Gym', -4_000),
    );
    expect(detectRecurring(history, TODAY)).toEqual([]);
    expect(detectRecurring(history, '2026-05-20')).toHaveLength(1);
  });

  it('lowers confidence for wildly varying amounts', () => {
    const steady = ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01'].map((d) =>
      tx(d, 'Power Co', -10_000),
    );
    const varying = [-4_000, -15_000, -9_000, -22_000].map((a, i) =>
      tx(steady[i]!.date, 'Power Co', a),
    );
    const [a] = detectRecurring(steady, TODAY);
    const [b] = detectRecurring(varying, TODAY);
    expect(b?.confidence ?? 0).toBeLessThan(a!.confidence);
  });

  it('is deterministic regardless of input order', () => {
    const history = [
      ...['2026-08-03', '2026-09-03', '2026-10-03', '2026-11-03'].map((d) =>
        tx(d, 'Spotify', -1_199),
      ),
      ...['2026-08-20', '2026-09-20', '2026-10-20', '2026-11-20'].map((d) =>
        tx(d, 'Comcast', -8_000),
      ),
    ];
    expect(detectRecurring([...history].reverse(), TODAY)).toEqual(detectRecurring(history, TODAY));
    expect(detectRecurring(history, TODAY).map((c) => c.merchant)).toEqual(['Spotify', 'Comcast']);
  });
});

describe('nextOccurrence', () => {
  it('clamps month ends', () => {
    expect(nextOccurrence('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(nextOccurrence('2026-11-30', 'quarterly')).toBe('2027-02-28');
    expect(nextOccurrence('2028-02-29', 'yearly')).toBe('2029-02-28');
    expect(nextOccurrence('2026-12-29', 'weekly')).toBe('2027-01-05');
  });
});

describe('monthlyEquivalentMinor', () => {
  it('converts to a monthly cost', () => {
    expect(monthlyEquivalentMinor(-120_000, 'yearly')).toBe(-10_000);
    expect(monthlyEquivalentMinor(-1_000, 'weekly')).toBe(-4_333);
    expect(monthlyEquivalentMinor(160_000, 'biweekly')).toBe(346_667);
  });
});
