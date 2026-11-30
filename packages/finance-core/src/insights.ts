import type { CurrencyCode, IsoMonth, MinorUnits } from '@savora/finance-models';
import type { SpendingBaseline } from './baseline';
import type { CashFlowSummary, CategorySpending } from './cash-flow';
import type { GoalStatus } from './goal-plan';
import { currencyFractionDigits, formatMoney } from './money';

export type InsightKind =
  | 'spending_exceeds_income'
  | 'goal_out_of_reach'
  | 'above_typical'
  | 'uncategorized'
  | 'irregular_set_aside'
  | 'largest_flexible';

export interface Insight {
  /** Stable id (kind + subject), usable as a React key. */
  id: string;
  kind: InsightKind;
  tone: 'warning' | 'info';
  title: string;
  detail: string;
  categoryId?: string;
  goalId?: string;
}

export interface InsightInput {
  currency: CurrencyCode;
  /** The month being summarized, and whether it has ended. */
  month: IsoMonth;
  monthIsComplete: boolean;
  monthCashFlow: CashFlowSummary;
  monthSpending: readonly CategorySpending[];
  baseline: SpendingBaseline | null;
  categories: readonly { id: string; name: string; type: string; isEssential: boolean }[];
  goals: readonly { id: string; name: string; status: GoalStatus | null }[];
  monthLabel: string;
}

/** A category is flagged as above typical when it exceeds the average by both margins. */
export const ABOVE_TYPICAL_MIN_SHARE = 0.25;
/** Minimum absolute excess, in major units (e.g. $25), so small categories don't trigger noise. */
export const ABOVE_TYPICAL_MIN_MAJOR_UNITS = 25;
/** Uncategorized share of typical spending that triggers a reminder. */
export const UNCATEGORIZED_MIN_SHARE = 0.1;

const ORDER: readonly InsightKind[] = [
  'spending_exceeds_income',
  'goal_out_of_reach',
  'above_typical',
  'uncategorized',
  'irregular_set_aside',
  'largest_flexible',
];

/**
 * Deterministic observations about recent finances, most important first. Every number comes
 * from the inputs; wording distinguishes actual spending ("spent") from estimates ("typical",
 * "about"). Returns at most `limit` insights.
 */
export function generateInsights(input: InsightInput, limit = 3): Insight[] {
  const { currency, baseline } = input;
  const money = (amount: MinorUnits) => formatMoney(amount, currency);
  const nameOf = (id: string) => input.categories.find((c) => c.id === id)?.name ?? 'Uncategorized';
  const insights: Insight[] = [];

  if (input.monthIsComplete && input.monthCashFlow.netMinor < 0) {
    insights.push({
      id: 'spending_exceeds_income',
      kind: 'spending_exceeds_income',
      tone: 'warning',
      title: `Spending exceeded income in ${input.monthLabel}`,
      detail: `You spent ${money(-input.monthCashFlow.netMinor)} more than came in.`,
    });
  }

  for (const goal of input.goals) {
    if (goal.status !== 'out_of_reach') continue;
    insights.push({
      id: `goal_out_of_reach:${goal.id}`,
      kind: 'goal_out_of_reach',
      tone: 'warning',
      title: `${goal.name} is out of reach at the current pace`,
      detail: 'Open the goal to see realistic options.',
      goalId: goal.id,
    });
  }

  if (baseline) {
    const minExcess = ABOVE_TYPICAL_MIN_MAJOR_UNITS * 10 ** currencyFractionDigits(currency);
    for (const spent of input.monthSpending) {
      if (spent.categoryId === null) continue;
      const typical = baseline.categories.find((c) => c.categoryId === spent.categoryId);
      if (!typical || typical.irregular) continue;
      const excess = spent.spentMinor - typical.averageSpendMinor;
      if (excess >= minExcess && excess >= typical.averageSpendMinor * ABOVE_TYPICAL_MIN_SHARE) {
        insights.push({
          id: `above_typical:${spent.categoryId}`,
          kind: 'above_typical',
          tone: 'info',
          title: `${nameOf(spent.categoryId)} is above your typical month`,
          detail: `${money(spent.spentMinor)} ${input.monthIsComplete ? 'spent' : 'spent so far'} in ${input.monthLabel}, compared with about ${money(typical.averageSpendMinor)} in a typical month.`,
          categoryId: spent.categoryId,
        });
      }
    }

    if (
      baseline.averageExpensesMinor > 0 &&
      baseline.uncategorizedSpendMinor >= baseline.averageExpensesMinor * UNCATEGORIZED_MIN_SHARE
    ) {
      const percent = Math.round(
        (baseline.uncategorizedSpendMinor / baseline.averageExpensesMinor) * 100,
      );
      insights.push({
        id: 'uncategorized',
        kind: 'uncategorized',
        tone: 'info',
        title: `About ${percent}% of spending is uncategorized`,
        detail: 'Categorizing it lets savings plans consider it.',
      });
    }

    const irregular = baseline.categories.filter((c) => c.irregular);
    if (irregular.length > 0) {
      const total = irregular.reduce((sum, c) => sum + c.averageSpendMinor, 0);
      insights.push({
        id: 'irregular_set_aside',
        kind: 'irregular_set_aside',
        tone: 'info',
        title: `Set aside about ${money(total)}/month for occasional costs`,
        detail: `Spending like ${irregular
          .slice(0, 2)
          .map((c) => nameOf(c.categoryId))
          .join(' and ')} doesn't happen every month, so plans spread it evenly.`,
      });
    }

    const flexible = baseline.categories.find((c) => {
      const category = input.categories.find((cat) => cat.id === c.categoryId);
      return category?.type === 'expense' && !category.isEssential && !c.irregular;
    });
    if (flexible) {
      insights.push({
        id: `largest_flexible:${flexible.categoryId}`,
        kind: 'largest_flexible',
        tone: 'info',
        title: `${nameOf(flexible.categoryId)} is your largest flexible category`,
        detail: `About ${money(flexible.averageSpendMinor)} in a typical month, the most of any category you haven't marked essential.`,
        categoryId: flexible.categoryId,
      });
    }
  }

  return insights
    .map((insight, index) => ({ insight, index }))
    .sort(
      (a, b) => ORDER.indexOf(a.insight.kind) - ORDER.indexOf(b.insight.kind) || a.index - b.index,
    )
    .slice(0, limit)
    .map(({ insight }) => insight);
}
