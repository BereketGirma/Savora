import { createRepositories, type Repositories } from '@savora/finance-db';
import { beforeEach, describe, expect, it } from 'vitest';
// Test-only helper; not part of finance-db's public entry point.
import { createMigratedTestDb } from '../../../packages/finance-db/src/test-utils/node-sqlite-driver';
import {
  buildGoalsOverview,
  compareStrategies,
  elapsedMonthShare,
  loadPlanningData,
  savedPlanAdherence,
  savePlanInputFrom,
} from './goal-planning';
import { buildHomeInsights } from './home-insights';
import { loadLocalDataset } from './local-dataset';

const TODAY = '2026-11-30';
let repos: Repositories;
let ids: { checking: string; savings: string; dining: string; rent: string; salary: string };

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
  const checking = await repos.accounts.create({
    name: 'Checking',
    type: 'checking',
    currency: 'USD',
    openingBalanceMinor: 0,
  });
  const savings = await repos.accounts.create({
    name: 'Savings',
    type: 'savings',
    currency: 'USD',
    openingBalanceMinor: 100_000,
  });
  const categories = await repos.categories.list();
  const byName = (name: string) => categories.find((c) => c.name === name)!.id;
  ids = {
    checking: checking.id,
    savings: savings.id,
    dining: byName('Dining Out'),
    rent: byName('Rent & Housing'),
    salary: byName('Salary'),
  };

  // Three identical months: $3,200 in, $1,400 rent, $300 dining → $1,500 surplus.
  for (const month of ['2026-08', '2026-09', '2026-10']) {
    const add = (amountMinor: number, categoryId: string) =>
      repos.transactions.create({
        accountId: checking.id,
        categoryId,
        date: `${month}-05`,
        description: 'x',
        amountMinor,
      });
    await add(320_000, ids.salary);
    await add(-140_000, ids.rent);
    await add(-30_000, ids.dining);
  }
  // Partial current month is ignored by the baseline.
  await repos.transactions.create({
    accountId: checking.id,
    categoryId: ids.dining,
    date: '2026-11-02',
    description: 'x',
    amountMinor: -99_000,
  });
});

describe('loadPlanningData', () => {
  it('builds the baseline from completed months only', async () => {
    const data = await loadPlanningData(repos, TODAY);
    expect(data.baseline).toMatchObject({
      months: ['2026-08', '2026-09', '2026-10'],
      isPartial: false,
      averageIncomeMinor: 320_000,
      averageExpensesMinor: 170_000,
      averageSurplusMinor: 150_000,
    });
  });
});

describe('buildGoalsOverview', () => {
  it('funds goals by priority and uses linked account balances', async () => {
    await repos.savingsGoals.create({
      name: 'Emergency',
      targetAmountMinor: 500_000,
      currentAmountMinor: 0,
      currency: 'USD',
      deadline: '2027-11-30',
      priority: 'high',
      monthlyContributionMinor: null,
      linkedAccountId: ids.savings,
    });
    await repos.savingsGoals.create({
      name: 'Car',
      targetAmountMinor: 1_500_000,
      currentAmountMinor: 0,
      currency: 'USD',
      deadline: '2027-11-30',
      priority: 'low',
      monthlyContributionMinor: null,
      linkedAccountId: null,
    });
    const overview = buildGoalsOverview(await loadPlanningData(repos, TODAY), TODAY);
    const [emergency, car] = overview.items;

    // Linked to the $1,000 savings account: $4,000 left over 12 months.
    expect(emergency).toMatchObject({ savedMinor: 100_000, availableSurplusMinor: 150_000 });
    expect(emergency!.plan).toMatchObject({ targetMonthlyMinor: 33_334, status: 'on_track' });

    // Car needs $1,250/month but only $1,166.66 is left after the emergency fund.
    expect(car!.availableSurplusMinor).toBe(116_666);
    expect(car!.plan).toMatchObject({ targetMonthlyMinor: 125_000, status: 'needs_changes' });
    expect(
      car!.plan!.plan.adjustments.find((a) => a.categoryId === ids.dining)?.reductionMinor,
    ).toBe(8_334);
    expect(overview.unallocatedMinor).toBe(0);
  });

  it('applies what-if scenarios without touching stored data', async () => {
    await repos.savingsGoals.create({
      name: 'Trip',
      targetAmountMinor: 300_000,
      currentAmountMinor: 0,
      currency: 'USD',
      deadline: '2027-02-28',
      priority: 'medium',
      monthlyContributionMinor: null,
      linkedAccountId: null,
    });
    const data = await loadPlanningData(repos, TODAY);
    const normal = buildGoalsOverview(data, TODAY).items[0]!.plan!;
    const rentUp = buildGoalsOverview(data, TODAY, {
      whatIf: { categoryDeltasMinor: { [ids.rent]: 50_000 } },
    }).items[0]!.plan!;
    expect(normal.status).toBe('on_track');
    expect(rentUp.surplusMinor).toBe(100_000);
    expect(rentUp.status).toBe('out_of_reach');
    expect(data.baseline!.averageSurplusMinor).toBe(150_000);
  });

  it('cannot plan without history or for another currency', async () => {
    await repos.savingsGoals.create({
      name: 'Euro trip',
      targetAmountMinor: 100_000,
      currentAmountMinor: 0,
      currency: 'EUR',
      deadline: null,
      priority: 'low',
      monthlyContributionMinor: null,
      linkedAccountId: null,
    });
    const overview = buildGoalsOverview(await loadPlanningData(repos, TODAY), TODAY);
    expect(overview.items[0]).toMatchObject({ plan: null, availableSurplusMinor: null });
  });
});

describe('compareStrategies', () => {
  it('plans one goal under each strategy', async () => {
    const goal = await repos.savingsGoals.create({
      name: 'Big',
      targetAmountMinor: 2_000_000,
      currentAmountMinor: 0,
      currency: 'USD',
      deadline: '2027-11-30',
      priority: 'high',
      monthlyContributionMinor: null,
      linkedAccountId: null,
    });
    const rows = compareStrategies(await loadPlanningData(repos, TODAY), goal.id, TODAY);
    expect(rows.map((r) => r.strategy)).toEqual(['comfort_first', 'balanced', 'fastest']);
    // Needs $1,666.67/month from a $1,500 surplus, so $166.67 of cuts. Dining ($300) is the only
    // flexible category: comfort-first may cut 30% ($90), balanced and fastest 50% ($150).
    expect(rows.map((r) => r.plan.plan.totalReductionMinor)).toEqual([9_000, 15_000, 15_000]);
    expect(rows.map((r) => r.plan.status)).toEqual([
      'out_of_reach',
      'out_of_reach',
      'out_of_reach',
    ]);
    expect(rows[1]!.plan.alternatives?.extraMonthlyIncomeNeededMinor).toBe(1_667);
  });
});

describe('saved plans', () => {
  it('saves the chosen plan and tracks this month against it', async () => {
    // $18,720 over 12 months needs $1,560/month; the surplus is $1,500, so $60 must come from dining.
    const goal = await repos.savingsGoals.create({
      name: 'Car',
      targetAmountMinor: 1_872_000,
      currentAmountMinor: 0,
      currency: 'USD',
      deadline: '2027-11-30',
      priority: 'high',
      monthlyContributionMinor: null,
      linkedAccountId: null,
    });
    const before = await loadPlanningData(repos, TODAY);
    const plan = buildGoalsOverview(before, TODAY).items[0]!.plan!;
    expect(plan.status).toBe('needs_changes');

    const input = savePlanInputFrom(goal, 'balanced', plan);
    expect(input.adjustments).toEqual([
      {
        categoryId: ids.dining,
        currentMonthlySpendMinor: 30_000,
        proposedMonthlySpendMinor: 24_000,
      },
    ]);
    await repos.savingsScenarios.saveForGoal(goal.id, input);

    // November so far has $990 of dining (from beforeEach): well over the $240 plan.
    const after = await loadPlanningData(repos, TODAY);
    const adherence = savedPlanAdherence(after, goal.id, TODAY);
    expect(adherence).toMatchObject({
      overCount: 1,
      rows: [{ categoryId: ids.dining, plannedMinor: 24_000, spentMinor: 99_000, status: 'over' }],
    });
    expect(savedPlanAdherence(after, 'no-such-goal', TODAY)).toBeNull();
  });

  it('computes how much of the month has passed', () => {
    expect(elapsedMonthShare('2026-11-15')).toBe(0.5);
    expect(elapsedMonthShare('2026-02-28')).toBe(1);
  });
});

describe('buildHomeInsights', () => {
  it('flags this month against the typical month', async () => {
    const dataset = (await loadLocalDataset(repos))!;
    const insights = buildHomeInsights(dataset, await loadPlanningData(repos, TODAY), TODAY);
    // November (in progress): dining $990 so far vs about $300 typical.
    expect(insights[0]).toMatchObject({ kind: 'above_typical', categoryId: ids.dining });
    expect(insights[0]!.detail).toContain('spent so far in November 2026');
    expect(insights.map((i) => i.kind)).toContain('largest_flexible');
  });
});
