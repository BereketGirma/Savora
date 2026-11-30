import {
  generateInsights,
  type Insight,
  monthOf,
  spendingByCategory,
  summarizeCashFlow,
} from '@savora/finance-core';
import type { IsoDate } from '@savora/finance-models';
import { formatMonth } from './dates';
import type { FinanceDataset } from './finance-dataset';
import { buildGoalsOverview, type PlanningData } from './goal-planning';

/**
 * Insights for the Home dashboard, from the same month the dashboard shows. Pure: callers load
 * the dataset and planning data.
 */
export function buildHomeInsights(
  dataset: FinanceDataset,
  planning: PlanningData,
  today: IsoDate,
): Insight[] {
  const overview = buildGoalsOverview(planning, today);
  return generateInsights({
    currency: dataset.currency,
    month: dataset.month,
    monthIsComplete: dataset.month < monthOf(today),
    monthLabel: formatMonth(dataset.month),
    monthCashFlow: summarizeCashFlow(dataset.transactions, dataset.currency),
    monthSpending: spendingByCategory(dataset.transactions, dataset.currency),
    baseline: planning.currency === dataset.currency ? planning.baseline : null,
    categories: dataset.categories,
    goals: overview.items.map((item) => ({
      id: item.goal.id,
      name: item.goal.name,
      status: item.plan?.status ?? null,
    })),
  });
}
