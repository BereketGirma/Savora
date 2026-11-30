import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from './errors';
import { createRepositories, type Repositories, type SavePlanInput } from './index';
import { createMigratedTestDb } from './test-utils/node-sqlite-driver';

let repos: Repositories;
let goalId: string;
let dining: string;
let shopping: string;

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
  const goal = await repos.savingsGoals.create({
    name: 'Trip',
    targetAmountMinor: 300_000,
    currentAmountMinor: 0,
    currency: 'USD',
    deadline: '2027-06-30',
    priority: 'medium',
    monthlyContributionMinor: null,
    linkedAccountId: null,
  });
  goalId = goal.id;
  const categories = await repos.categories.list();
  dining = categories.find((c) => c.name === 'Dining Out')!.id;
  shopping = categories.find((c) => c.name === 'Shopping')!.id;
});

const plan = (overrides: Partial<SavePlanInput> = {}): SavePlanInput => ({
  name: 'Balanced plan',
  strategy: 'balanced',
  targetMonthlySavingsMinor: 50_000,
  currency: 'USD',
  adjustments: [
    { categoryId: dining, currentMonthlySpendMinor: 15_000, proposedMonthlySpendMinor: 10_000 },
  ],
  ...overrides,
});

describe('saved plans', () => {
  it('saves and reads a plan for a goal', async () => {
    await repos.savingsScenarios.saveForGoal(goalId, plan());
    const saved = await repos.savingsScenarios.getForGoal(goalId);
    expect(saved?.scenario).toMatchObject({
      goalId,
      strategy: 'balanced',
      targetMonthlySavingsMinor: 50_000,
    });
    expect(saved?.adjustments).toMatchObject([
      { categoryId: dining, currentMonthlySpendMinor: 15_000, proposedMonthlySpendMinor: 10_000 },
    ]);
    expect(await repos.savingsScenarios.goalIdsWithPlans()).toEqual([goalId]);
  });

  it('replaces the previous plan for the same goal', async () => {
    await repos.savingsScenarios.saveForGoal(goalId, plan());
    await repos.savingsScenarios.saveForGoal(
      goalId,
      plan({
        strategy: 'comfort_first',
        adjustments: [
          {
            categoryId: shopping,
            currentMonthlySpendMinor: 5_500,
            proposedMonthlySpendMinor: 4_000,
          },
        ],
      }),
    );
    const saved = await repos.savingsScenarios.getForGoal(goalId);
    expect(saved?.scenario.strategy).toBe('comfort_first');
    expect(saved?.adjustments.map((a) => a.categoryId)).toEqual([shopping]);
  });

  it('rolls back entirely on invalid input', async () => {
    await repos.savingsScenarios.saveForGoal(goalId, plan());
    await expect(
      repos.savingsScenarios.saveForGoal(
        goalId,
        plan({
          adjustments: [
            { categoryId: dining, currentMonthlySpendMinor: 1, proposedMonthlySpendMinor: -1 },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await repos.savingsScenarios.getForGoal(goalId))?.scenario.strategy).toBe('balanced');
  });

  it('rejects a currency mismatch', async () => {
    await expect(
      repos.savingsScenarios.saveForGoal(goalId, plan({ currency: 'EUR' })),
    ).rejects.toThrow('currency');
  });

  it('is removed with its goal, and loses adjustments for deleted categories', async () => {
    await repos.savingsScenarios.saveForGoal(
      goalId,
      plan({
        adjustments: [
          {
            categoryId: dining,
            currentMonthlySpendMinor: 15_000,
            proposedMonthlySpendMinor: 10_000,
          },
          {
            categoryId: shopping,
            currentMonthlySpendMinor: 5_500,
            proposedMonthlySpendMinor: 4_000,
          },
        ],
      }),
    );
    await repos.categories.delete(shopping);
    expect(
      (await repos.savingsScenarios.getForGoal(goalId))?.adjustments.map((a) => a.categoryId),
    ).toEqual([dining]);

    await repos.savingsGoals.delete(goalId);
    expect(await repos.savingsScenarios.getForGoal(goalId)).toBeNull();
  });
});
