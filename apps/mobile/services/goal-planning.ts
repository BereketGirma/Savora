import {
  allocateSurplus,
  applyWhatIf,
  type BaselineAdjustments,
  type CategorySettings,
  computeBaseline,
  type CustomRules,
  type GoalPlan,
  type GoalProgress,
  goalProgress,
  monthOf,
  planGoal,
  type PlanStrategy,
  selectBaselineMonths,
  type SpendingBaseline,
} from '@savora/finance-core';
import type { AccountWithBalance, Repositories } from '@savora/finance-db';
import type { Category, CurrencyCode, IsoDate, SavingsGoal } from '@savora/finance-models';
import { monthRange } from './dates';
import { primaryCurrency, savedAmountMinor } from './local-dataset';

/** Everything goal planning needs, loaded once from the database. */
export interface PlanningData {
  currency: CurrencyCode | null;
  baseline: SpendingBaseline | null;
  categories: Category[];
  goals: SavingsGoal[];
  accounts: AccountWithBalance[];
}

export async function loadPlanningData(repos: Repositories, today: IsoDate): Promise<PlanningData> {
  const [accounts, categories, goals, months] = await Promise.all([
    repos.accounts.list(),
    repos.categories.list(),
    repos.savingsGoals.list(),
    repos.transactions.monthsWithData(),
  ]);
  const currency = primaryCurrency(accounts);
  const selection = selectBaselineMonths(months, monthOf(today));
  if (!currency || selection.months.length === 0) {
    return { currency, baseline: null, categories, goals, accounts };
  }
  const from = monthRange(selection.months[0]!).from;
  const to = monthRange(selection.months[selection.months.length - 1]!).to;
  const entries = (await repos.transactions.listInRange(from, to)).filter(
    (t) => t.currency === currency,
  );
  return {
    currency,
    baseline: computeBaseline(entries, selection, currency),
    categories,
    goals,
    accounts,
  };
}

/** Flexibility settings for spending categories (income and transfers are never cut). */
export function categorySettingsFrom(categories: readonly Category[]): CategorySettings[] {
  return categories
    .filter((c) => c.type === 'expense')
    .map((c) => ({
      categoryId: c.id,
      isEssential: c.isEssential,
      minimumSpendMinor: c.minimumSpendMinor,
      disruptionWeight: c.disruptionWeight,
    }));
}

export interface GoalOverviewItem {
  goal: SavingsGoal;
  savedMinor: number;
  progress: GoalProgress;
  /** `null` when the goal can't be planned (no history yet, or a different currency). */
  plan: GoalPlan | null;
  /** Monthly surplus left for this goal after higher-priority goals. */
  availableSurplusMinor: number | null;
}

export interface GoalsOverview {
  items: GoalOverviewItem[];
  baseline: SpendingBaseline | null;
  unallocatedMinor: number | null;
}

interface PlanOptions {
  strategy?: PlanStrategy;
  whatIf?: BaselineAdjustments;
  custom?: CustomRules;
}

/**
 * Plans every goal against one shared surplus: goals are funded in priority order, and each
 * goal's plan only sees the surplus left after the goals ahead of it.
 */
export function buildGoalsOverview(
  data: PlanningData,
  today: IsoDate,
  { strategy = 'balanced', whatIf, custom }: PlanOptions = {},
): GoalsOverview {
  const baseline = data.baseline && whatIf ? applyWhatIf(data.baseline, whatIf) : data.baseline;
  const settings = categorySettingsFrom(data.categories);

  const base = data.goals.map((goal) => {
    const savedMinor = savedAmountMinor(goal, data.accounts);
    const progress = goalProgress({
      targetAmountMinor: goal.targetAmountMinor,
      currentAmountMinor: savedMinor,
    });
    const plannable = baseline !== null && goal.currency === data.currency;
    const plan = plannable
      ? planGoal({
          targetMinor: goal.targetAmountMinor,
          savedMinor,
          deadline: goal.deadline,
          monthlyContributionMinor: goal.monthlyContributionMinor,
          today,
          baseline,
          categorySettings: settings,
          strategy,
          custom,
        })
      : null;
    return { goal, savedMinor, progress, plan };
  });

  if (!baseline) {
    return {
      items: base.map((item) => ({ ...item, availableSurplusMinor: null })),
      baseline,
      unallocatedMinor: null,
    };
  }

  const { allocations, unallocatedMinor } = allocateSurplus(
    baseline.averageSurplusMinor,
    base.flatMap(({ goal, plan }) =>
      plan
        ? [
            {
              id: goal.id,
              priority: goal.priority,
              deadline: goal.deadline,
              neededMonthlyMinor: plan.targetMonthlyMinor,
            },
          ]
        : [],
    ),
  );
  const availableById = new Map(allocations.map((a) => [a.id, a.availableBeforeMinor]));

  const items = base.map((item) => {
    const available = availableById.get(item.goal.id);
    if (!item.plan || available === undefined) return { ...item, availableSurplusMinor: null };
    const plan = planGoal({
      targetMinor: item.goal.targetAmountMinor,
      savedMinor: item.savedMinor,
      deadline: item.goal.deadline,
      monthlyContributionMinor: item.goal.monthlyContributionMinor,
      today,
      baseline,
      availableSurplusMinor: available,
      categorySettings: settings,
      strategy,
      custom,
    });
    return { ...item, plan, availableSurplusMinor: available };
  });
  return { items, baseline, unallocatedMinor };
}

export const COMPARED_STRATEGIES: readonly PlanStrategy[] = [
  'comfort_first',
  'balanced',
  'fastest',
];

/** The same goal planned under each standard strategy, for side-by-side comparison. */
export function compareStrategies(
  data: PlanningData,
  goalId: string,
  today: IsoDate,
  whatIf?: BaselineAdjustments,
): { strategy: PlanStrategy; plan: GoalPlan }[] {
  return COMPARED_STRATEGIES.flatMap((strategy) => {
    const item = buildGoalsOverview(data, today, { strategy, whatIf }).items.find(
      (i) => i.goal.id === goalId,
    );
    return item?.plan ? [{ strategy, plan: item.plan }] : [];
  });
}
