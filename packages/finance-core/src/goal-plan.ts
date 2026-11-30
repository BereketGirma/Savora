import type { IsoDate, IsoMonth, MinorUnits } from '@savora/finance-models';
import type { SpendingBaseline } from './baseline';
import { addMonths, contributionMonths, monthOf } from './calendar';
import { ceilDiv } from './integer-math';
import {
  type CategoryFlexibility,
  type CustomRules,
  optimizeSavings,
  type PlanStrategy,
  type SavingsPlan,
} from './optimizer';

/** Category settings that shape a plan, independent of spending history. */
export type CategorySettings = Omit<CategoryFlexibility, 'currentMinor'>;

export interface GoalPlanInput {
  targetMinor: MinorUnits;
  savedMinor: MinorUnits;
  deadline: IsoDate | null;
  /** The user's chosen monthly contribution, used when there is no deadline. */
  monthlyContributionMinor: MinorUnits | null;
  today: IsoDate;
  baseline: SpendingBaseline;
  /**
   * Monthly surplus available to this goal. Defaults to the baseline surplus; lower it when
   * higher-priority goals claim part of the surplus (see `allocateSurplus`).
   */
  availableSurplusMinor?: MinorUnits;
  categorySettings: readonly CategorySettings[];
  strategy: PlanStrategy;
  custom?: CustomRules;
}

export type GoalStatus =
  /** Already saved the target. */
  | 'complete'
  /** The typical surplus already covers the needed monthly saving. */
  | 'on_track'
  /** Reachable with the spending changes in `plan`. */
  | 'needs_changes'
  /** Not reachable even with the largest reductions this strategy allows. */
  | 'out_of_reach'
  /** No deadline or chosen contribution, and nothing is left over each month. */
  | 'no_surplus';

export interface GoalAlternatives {
  /** Most this strategy's limits allow saving per month. */
  maxMonthlySavingsMinor: MinorUnits;
  /** Total saved by the deadline at that maximum. */
  achievableByDeadlineMinor: MinorUnits | null;
  /** Month the goal would be reached at that maximum, if ever. */
  completionAtMaxSavings: IsoMonth | null;
  /** Extra monthly income needed on top of the maximum reductions. */
  extraMonthlyIncomeNeededMinor: MinorUnits;
}

export interface GoalPlan {
  remainingMinor: MinorUnits;
  /** Monthly contributions possible before the deadline; `null` without a deadline. */
  monthsUntilDeadline: number | null;
  /** True when the deadline is this month or already passed. */
  deadlineTooSoon: boolean;
  /** How much to save per month, and why. */
  targetMonthlyMinor: MinorUnits;
  targetBasis: 'deadline' | 'chosen_contribution' | 'surplus';
  surplusMinor: MinorUnits;
  plan: SavingsPlan;
  /** Planned monthly saving: the target when reachable, otherwise the maximum possible. */
  plannedMonthlySavingsMinor: MinorUnits;
  projectedCompletion: IsoMonth | null;
  status: GoalStatus;
  /** Present when the goal is out of reach, to suggest realistic options. */
  alternatives: GoalAlternatives | null;
}

/**
 * Month in which `remaining` is fully saved at `monthly` per month, counting the current month
 * as the first contribution. `null` if the monthly amount is not positive.
 */
export function projectCompletion(
  remainingMinor: MinorUnits,
  monthlyMinor: MinorUnits,
  currentMonth: IsoMonth,
): IsoMonth | null {
  if (remainingMinor <= 0) return currentMonth;
  if (monthlyMinor <= 0) return null;
  return addMonths(currentMonth, ceilDiv(remainingMinor, monthlyMinor) - 1);
}

/** Deterministic plan for one goal: what to save, whether it is reachable, and how. */
export function planGoal(input: GoalPlanInput): GoalPlan {
  const { baseline, today } = input;
  const currentMonth = monthOf(today);
  const remainingMinor = Math.max(0, input.targetMinor - input.savedMinor);
  const surplusMinor = input.availableSurplusMinor ?? baseline.averageSurplusMinor;

  const monthsUntilDeadline = input.deadline ? contributionMonths(today, input.deadline) : null;
  const deadlineTooSoon = monthsUntilDeadline !== null && monthsUntilDeadline === 0;

  let targetMonthlyMinor: MinorUnits;
  let targetBasis: GoalPlan['targetBasis'];
  if (monthsUntilDeadline !== null) {
    targetMonthlyMinor = ceilDiv(remainingMinor, Math.max(1, monthsUntilDeadline));
    targetBasis = 'deadline';
  } else if (input.monthlyContributionMinor !== null && input.monthlyContributionMinor > 0) {
    targetMonthlyMinor = input.monthlyContributionMinor;
    targetBasis = 'chosen_contribution';
  } else {
    targetMonthlyMinor = Math.max(0, surplusMinor);
    targetBasis = 'surplus';
  }
  targetMonthlyMinor = Math.min(targetMonthlyMinor, remainingMinor);

  const categories: CategoryFlexibility[] = input.categorySettings.flatMap((settings) => {
    const history = baseline.categories.find((c) => c.categoryId === settings.categoryId);
    return history ? [{ ...settings, currentMinor: history.averageSpendMinor }] : [];
  });
  const plan = optimizeSavings({
    strategy: input.strategy,
    categories,
    requiredReductionMinor: Math.max(0, targetMonthlyMinor - surplusMinor),
    custom: input.custom,
  });

  const maxMonthlySavingsMinor = Math.max(0, surplusMinor + plan.maxPossibleReductionMinor);
  const reachable = remainingMinor === 0 || (plan.feasible && !deadlineTooSoon);
  const plannedMonthlySavingsMinor = reachable
    ? targetMonthlyMinor
    : Math.min(maxMonthlySavingsMinor, remainingMinor);
  const projectedCompletion = projectCompletion(
    remainingMinor,
    plannedMonthlySavingsMinor,
    currentMonth,
  );

  let status: GoalStatus;
  if (remainingMinor === 0) status = 'complete';
  else if (targetBasis === 'surplus' && targetMonthlyMinor <= 0) status = 'no_surplus';
  else if (!reachable) status = 'out_of_reach';
  else status = plan.requiredReductionMinor === 0 ? 'on_track' : 'needs_changes';

  const alternatives: GoalAlternatives | null =
    status === 'out_of_reach'
      ? {
          maxMonthlySavingsMinor,
          achievableByDeadlineMinor:
            monthsUntilDeadline === null
              ? null
              : Math.min(
                  input.targetMinor,
                  input.savedMinor + maxMonthlySavingsMinor * monthsUntilDeadline,
                ),
          completionAtMaxSavings: projectCompletion(
            remainingMinor,
            maxMonthlySavingsMinor,
            currentMonth,
          ),
          extraMonthlyIncomeNeededMinor: Math.max(0, targetMonthlyMinor - maxMonthlySavingsMinor),
        }
      : null;

  return {
    remainingMinor,
    monthsUntilDeadline,
    deadlineTooSoon,
    targetMonthlyMinor,
    targetBasis,
    surplusMinor,
    plan,
    plannedMonthlySavingsMinor,
    projectedCompletion,
    status,
    alternatives,
  };
}
