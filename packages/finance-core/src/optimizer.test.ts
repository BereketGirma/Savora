import { describe, expect, it } from 'vitest';
import {
  type CategoryFlexibility,
  categoryFloor,
  optimizeSavings,
  type PlanStrategy,
} from './optimizer';

/** The product brief's example budget ($2,450/month of expenses). */
const brief: CategoryFlexibility[] = [
  {
    categoryId: 'rent',
    currentMinor: 140_000,
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 10,
  },
  {
    categoryId: 'groceries',
    currentMinor: 42_000,
    isEssential: true,
    minimumSpendMinor: 30_000,
    disruptionWeight: 7,
  },
  {
    categoryId: 'utilities',
    currentMinor: 13_000,
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 8,
  },
  {
    categoryId: 'transport',
    currentMinor: 14_000,
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 6,
  },
  {
    categoryId: 'dining',
    currentMinor: 15_000,
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 3,
  },
  {
    categoryId: 'subscriptions',
    currentMinor: 4_500,
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 2,
  },
  {
    categoryId: 'shopping',
    currentMinor: 5_500,
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 3,
  },
];

function reductionOf(plan: ReturnType<typeof optimizeSavings>, id: string) {
  return plan.adjustments.find((a) => a.categoryId === id)?.reductionMinor;
}

describe('categoryFloor', () => {
  it('protects essentials unless a minimum is set, and caps flexible cuts', () => {
    expect(categoryFloor(brief[0]!, 50, false)).toEqual({
      floorMinor: 140_000,
      floorReason: 'essential',
    });
    expect(categoryFloor(brief[1]!, 50, false)).toEqual({
      floorMinor: 30_000,
      floorReason: 'minimum_spend',
    });
    expect(categoryFloor(brief[4]!, 50, false)).toEqual({
      floorMinor: 7_500,
      floorReason: 'max_cut',
    });
    expect(categoryFloor(brief[4]!, 50, true)).toEqual({
      floorMinor: 15_000,
      floorReason: 'protected',
    });
  });

  it('never lets a minimum lower the floor below the cut cap, or exceed current spend', () => {
    const dining = { ...brief[4]!, minimumSpendMinor: 0 };
    expect(categoryFloor(dining, 50, false)).toEqual({ floorMinor: 7_500, floorReason: 'max_cut' });
    const tiny = { ...brief[4]!, minimumSpendMinor: 99_999 };
    expect(categoryFloor(tiny, 50, false).floorMinor).toBe(15_000);
  });
});

describe('optimizeSavings', () => {
  it('needs no changes when nothing is required', () => {
    const plan = optimizeSavings({
      strategy: 'balanced',
      categories: brief,
      requiredReductionMinor: 0,
    });
    expect(plan).toMatchObject({ totalReductionMinor: 0, feasible: true, disruptionScore: 0 });
    expect(plan.adjustments.every((a) => a.proposedMinor === a.currentMinor)).toBe(true);
  });

  it('meets the requirement exactly, never touching untouchable essentials', () => {
    const plan = optimizeSavings({
      strategy: 'balanced',
      categories: brief,
      requiredReductionMinor: 10_000,
    });
    expect(plan.feasible).toBe(true);
    expect(plan.totalReductionMinor).toBe(10_000);
    for (const id of ['rent', 'utilities', 'transport']) expect(reductionOf(plan, id)).toBe(0);
    for (const a of plan.adjustments) expect(a.proposedMinor).toBeGreaterThanOrEqual(a.floorMinor);
  });

  it('cuts low-disruption categories proportionally more', () => {
    const plan = optimizeSavings({
      strategy: 'balanced',
      categories: brief,
      requiredReductionMinor: 5_000,
    });
    const share = (id: string) =>
      reductionOf(plan, id)! / brief.find((c) => c.categoryId === id)!.currentMinor;
    expect(share('subscriptions')).toBeGreaterThan(share('dining'));
    expect(share('dining')).toBeGreaterThan(share('groceries'));
  });

  it('comfort-first is gentler on painful categories than balanced', () => {
    const balanced = optimizeSavings({
      strategy: 'balanced',
      categories: brief,
      requiredReductionMinor: 12_000,
    });
    const comfort = optimizeSavings({
      strategy: 'comfort_first',
      categories: brief,
      requiredReductionMinor: 12_000,
    });
    expect(reductionOf(comfort, 'groceries')!).toBeLessThan(reductionOf(balanced, 'groceries')!);
  });

  it('fastest takes every allowed reduction', () => {
    const plan = optimizeSavings({
      strategy: 'fastest',
      categories: brief,
      requiredReductionMinor: 1,
    });
    // groceries 12000 (to its 300 minimum) + dining 7500 + subscriptions 2250 + shopping 2750
    expect(plan.totalReductionMinor).toBe(24_500);
    expect(plan.maxPossibleReductionMinor).toBe(24_500);
  });

  it('reports infeasibility instead of breaking floors (the brief asks for $250 more)', () => {
    const plan = optimizeSavings({
      strategy: 'balanced',
      categories: brief,
      requiredReductionMinor: 25_000,
    });
    expect(plan).toMatchObject({
      feasible: false,
      totalReductionMinor: 24_500,
      maxPossibleReductionMinor: 24_500,
    });
    for (const a of plan.adjustments) expect(a.proposedMinor).toBe(a.floorMinor);
  });

  it('respects custom protections and cut limits', () => {
    const plan = optimizeSavings({
      strategy: 'custom',
      categories: brief,
      requiredReductionMinor: 5_000,
      custom: { protectedCategoryIds: ['groceries'], maxCutPercent: 20 },
    });
    expect(reductionOf(plan, 'groceries')).toBe(0);
    expect(plan.maxPossibleReductionMinor).toBe(3_000 + 900 + 1_100);
    expect(plan.feasible).toBe(true);
  });

  it('uses zero-weight categories first', () => {
    const categories: CategoryFlexibility[] = [
      {
        categoryId: 'a',
        currentMinor: 10_000,
        isEssential: false,
        minimumSpendMinor: null,
        disruptionWeight: 0,
      },
      {
        categoryId: 'b',
        currentMinor: 10_000,
        isEssential: false,
        minimumSpendMinor: null,
        disruptionWeight: 5,
      },
    ];
    const small = optimizeSavings({
      strategy: 'balanced',
      categories,
      requiredReductionMinor: 4_000,
    });
    expect([reductionOf(small, 'a'), reductionOf(small, 'b')]).toEqual([4_000, 0]);
    const large = optimizeSavings({
      strategy: 'balanced',
      categories,
      requiredReductionMinor: 7_000,
    });
    expect([reductionOf(large, 'a'), reductionOf(large, 'b')]).toEqual([5_000, 2_000]);
  });

  it('is deterministic regardless of input order', () => {
    const forward = optimizeSavings({
      strategy: 'balanced',
      categories: brief,
      requiredReductionMinor: 9_999,
    });
    const reversed = optimizeSavings({
      strategy: 'balanced',
      categories: [...brief].reverse(),
      requiredReductionMinor: 9_999,
    });
    expect(reversed).toEqual(forward);
  });
});

/** Small deterministic PRNG so property tests are reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('optimizeSavings properties (500 random budgets)', () => {
  const random = mulberry32(20261130);
  const int = (max: number) => Math.floor(random() * max);
  const strategies: PlanStrategy[] = ['balanced', 'comfort_first', 'fastest'];

  for (let run = 0; run < 500; run += 1) {
    const categories: CategoryFlexibility[] = Array.from({ length: 1 + int(8) }, (_, i) => ({
      categoryId: `c${i}`,
      currentMinor: 1 + int(200_000),
      isEssential: random() < 0.3,
      minimumSpendMinor: random() < 0.3 ? int(100_000) : null,
      disruptionWeight: int(11),
    }));
    const strategy = strategies[run % strategies.length]!;
    const required = int(150_000);
    const plan = optimizeSavings({ strategy, categories, requiredReductionMinor: required });

    it(`run ${run}: exact totals, floors respected, optimal allocation`, () => {
      const sum = plan.adjustments.reduce((s, a) => s + a.reductionMinor, 0);
      expect(sum).toBe(plan.totalReductionMinor);
      for (const a of plan.adjustments) {
        expect(Number.isSafeInteger(a.reductionMinor)).toBe(true);
        expect(a.reductionMinor).toBeGreaterThanOrEqual(0);
        expect(a.proposedMinor).toBeGreaterThanOrEqual(a.floorMinor);
        expect(a.proposedMinor + a.reductionMinor).toBe(a.currentMinor);
      }
      if (strategy === 'fastest') {
        expect(plan.totalReductionMinor).toBe(plan.maxPossibleReductionMinor);
        return;
      }
      expect(plan.totalReductionMinor).toBe(Math.min(required, plan.maxPossibleReductionMinor));
      expect(plan.feasible).toBe(required <= plan.maxPossibleReductionMinor);

      // KKT optimality: a weighted category with spare room must not have a lower marginal cost
      // than one that is being cut (up to one minor unit of rounding).
      const power = strategy === 'comfort_first' ? 2 : 1;
      const weightOf = (id: string) =>
        categories.find((c) => c.categoryId === id)!.disruptionWeight;
      const weighted = plan.adjustments.filter((a) => weightOf(a.categoryId) > 0);
      const marginal = (a: (typeof weighted)[number], r: number) =>
        (weightOf(a.categoryId) ** power * 2 * r) / a.currentMinor;
      for (const cut of weighted.filter((a) => a.reductionMinor > 0)) {
        for (const spare of weighted.filter((a) => a.proposedMinor > a.floorMinor)) {
          expect(marginal(cut, cut.reductionMinor - 1)).toBeLessThanOrEqual(
            marginal(spare, spare.reductionMinor + 1) + 1e-9,
          );
        }
      }
    });
  }
});
