import { describe, expect, it } from 'vitest';
import type { SpendingBaseline } from './baseline';
import { explainGoalPlan } from './explain';
import { type CategorySettings, planGoal, projectCompletion } from './goal-plan';

/** The brief: $3,200 income, $2,450 expenses, $750 surplus. */
const baseline: SpendingBaseline = {
  currency: 'USD',
  months: ['2026-08', '2026-09', '2026-10'],
  isPartial: false,
  averageIncomeMinor: 320_000,
  averageExpensesMinor: 245_000,
  averageSurplusMinor: 75_000,
  categories: [
    { categoryId: 'rent', averageSpendMinor: 140_000 },
    { categoryId: 'groceries', averageSpendMinor: 42_000 },
    { categoryId: 'utilities', averageSpendMinor: 13_000 },
    { categoryId: 'phone', averageSpendMinor: 11_000 },
    { categoryId: 'transport', averageSpendMinor: 14_000 },
    { categoryId: 'dining', averageSpendMinor: 15_000 },
    { categoryId: 'subscriptions', averageSpendMinor: 4_500 },
    { categoryId: 'shopping', averageSpendMinor: 5_500 },
  ],
  uncategorizedSpendMinor: 0,
};

const settings: CategorySettings[] = [
  { categoryId: 'rent', isEssential: true, minimumSpendMinor: null, disruptionWeight: 10 },
  { categoryId: 'groceries', isEssential: true, minimumSpendMinor: 30_000, disruptionWeight: 7 },
  { categoryId: 'utilities', isEssential: true, minimumSpendMinor: null, disruptionWeight: 8 },
  { categoryId: 'phone', isEssential: true, minimumSpendMinor: null, disruptionWeight: 6 },
  { categoryId: 'transport', isEssential: true, minimumSpendMinor: null, disruptionWeight: 6 },
  { categoryId: 'dining', isEssential: false, minimumSpendMinor: null, disruptionWeight: 3 },
  { categoryId: 'subscriptions', isEssential: false, minimumSpendMinor: null, disruptionWeight: 2 },
  { categoryId: 'shopping', isEssential: false, minimumSpendMinor: null, disruptionWeight: 3 },
];

const base = {
  savedMinor: 0,
  monthlyContributionMinor: null,
  today: '2026-11-30',
  baseline,
  categorySettings: settings,
  strategy: 'balanced' as const,
};

const names: Record<string, string> = {
  dining: 'Dining Out',
  groceries: 'Groceries',
  subscriptions: 'Subscriptions',
  shopping: 'Shopping',
  rent: 'Rent',
  utilities: 'Utilities',
  phone: 'Phone',
  transport: 'Transportation',
};
const nameOf = (id: string) => names[id] ?? id;

describe('projectCompletion', () => {
  it('counts the current month as the first contribution', () => {
    expect(projectCompletion(100_000, 25_000, '2026-11')).toBe('2027-02');
    expect(projectCompletion(100_001, 25_000, '2026-11')).toBe('2027-03');
    expect(projectCompletion(0, 0, '2026-11')).toBe('2026-11');
    expect(projectCompletion(1, 0, '2026-11')).toBeNull();
  });
});

describe('planGoal', () => {
  it('is on track when the surplus covers the deadline ($5,000 in 12 months)', () => {
    const plan = planGoal({
      ...base,
      targetMinor: 500_000,
      savedMinor: 100_000,
      deadline: '2027-11-30',
    });
    expect(plan).toMatchObject({
      remainingMinor: 400_000,
      monthsUntilDeadline: 12,
      targetMonthlyMinor: 33_334, // rounded up so the goal is actually met
      targetBasis: 'deadline',
      status: 'on_track',
      projectedCompletion: '2027-10',
      alternatives: null,
    });
    expect(plan.plan.totalReductionMinor).toBe(0);
  });

  it('finds spending changes when the surplus falls short', () => {
    // $1,000/month chosen; surplus $750 → $200 of cuts is within the $245 possible.
    const plan = planGoal({
      ...base,
      targetMinor: 2_000_000,
      deadline: null,
      monthlyContributionMinor: 95_000,
    });
    expect(plan.status).toBe('needs_changes');
    expect(plan.plan.requiredReductionMinor).toBe(20_000);
    expect(plan.plan.totalReductionMinor).toBe(20_000);
    expect(plan.plannedMonthlySavingsMinor).toBe(95_000);
  });

  it('explains infeasible goals with realistic alternatives (the brief: save $1,000/month)', () => {
    const plan = planGoal({ ...base, targetMinor: 1_200_000, deadline: '2027-11-30' });
    expect(plan.targetMonthlyMinor).toBe(100_000);
    expect(plan.status).toBe('out_of_reach');
    expect(plan.alternatives).toEqual({
      maxMonthlySavingsMinor: 99_500, // $750 surplus + $245 of allowed cuts
      achievableByDeadlineMinor: 1_194_000,
      completionAtMaxSavings: '2027-11',
      extraMonthlyIncomeNeededMinor: 500,
    });
    expect(plan.plannedMonthlySavingsMinor).toBe(99_500);

    const text = explainGoalPlan(plan, 'USD', nameOf);
    expect(text).toContain('Realistic options:');
    expect(text).toContain('• Move the deadline to November 2027.');
    expect(text).toContain('• Find about $5.00 more income per month.');
    expect(text.join(' ')).toContain('Rent (marked essential)');
  });

  it('uses the surplus when there is no deadline or chosen contribution', () => {
    const plan = planGoal({ ...base, targetMinor: 300_000, deadline: null });
    expect(plan).toMatchObject({
      targetBasis: 'surplus',
      targetMonthlyMinor: 75_000,
      status: 'on_track',
      projectedCompletion: '2027-02',
    });
  });

  it('reports no surplus instead of inventing a plan', () => {
    const broke = { ...baseline, averageSurplusMinor: -5_000 };
    const plan = planGoal({ ...base, baseline: broke, targetMinor: 300_000, deadline: null });
    expect(plan.status).toBe('no_surplus');
    expect(plan.projectedCompletion).toBeNull();
  });

  it('flags deadlines that are too soon', () => {
    // A deadline next month leaves one contribution (this month).
    const nextMonth = planGoal({ ...base, targetMinor: 50_000, deadline: '2026-12-31' });
    expect(nextMonth).toMatchObject({
      monthsUntilDeadline: 1,
      deadlineTooSoon: false,
      status: 'on_track',
    });
    // A deadline today or in the past leaves none.
    for (const deadline of ['2026-11-30', '2026-11-15']) {
      const plan = planGoal({ ...base, targetMinor: 100_000, deadline });
      expect(plan).toMatchObject({ deadlineTooSoon: true, status: 'out_of_reach' });
      expect(explainGoalPlan(plan, 'USD', nameOf)[0]).toContain('needed right away');
    }
  });

  it('is complete when the target is already saved', () => {
    const plan = planGoal({
      ...base,
      targetMinor: 100_000,
      savedMinor: 120_000,
      deadline: '2027-01-01',
    });
    expect(plan).toMatchObject({ status: 'complete', remainingMinor: 0, targetMonthlyMinor: 0 });
    expect(explainGoalPlan(plan, 'USD', nameOf)).toEqual([
      'You have already saved the full target. Nice work.',
    ]);
  });

  it('respects a reduced surplus from higher-priority goals', () => {
    // $5,000 over 12 months needs $416.67/month; only $200 of surplus is left for this goal.
    const plan = planGoal({
      ...base,
      targetMinor: 500_000,
      deadline: '2027-11-30',
      availableSurplusMinor: 20_000,
    });
    expect(plan.targetMonthlyMinor).toBe(41_667);
    expect(plan.status).toBe('needs_changes');
    expect(plan.plan.requiredReductionMinor).toBe(21_667);
  });

  it('applies the chosen strategy', () => {
    const balanced = planGoal({
      ...base,
      targetMinor: 2_000_000,
      deadline: null,
      monthlyContributionMinor: 95_000,
    });
    const comfort = planGoal({
      ...base,
      targetMinor: 2_000_000,
      deadline: null,
      monthlyContributionMinor: 95_000,
      strategy: 'comfort_first',
    });
    // Comfort-first caps cuts at 30%, so $200 is out of reach where balanced (50%) manages it.
    expect(balanced.status).toBe('needs_changes');
    expect(comfort.status).toBe('out_of_reach');
  });

  it('describes needed changes category by category', () => {
    const plan = planGoal({
      ...base,
      targetMinor: 2_000_000,
      deadline: null,
      monthlyContributionMinor: 80_000,
    });
    const text = explainGoalPlan(plan, 'USD', nameOf);
    expect(text[0]).toBe('You chose to save $800.00 per month.');
    expect(text[1]).toBe('In a typical recent month, $750.00 is left after expenses.');
    expect(text[2]).toBe('Closing the $50.00 gap needs these estimated monthly changes:');
    expect(text.some((line) => line.startsWith('• Subscriptions: $45.00 → '))).toBe(true);
  });
});
