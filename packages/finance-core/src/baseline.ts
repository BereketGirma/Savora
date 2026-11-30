import type { CurrencyCode, IsoMonth, MinorUnits } from '@savora/finance-models';
import { type CashFlowEntry, spendingByCategory, summarizeCashFlow } from './cash-flow';
import { roundDiv } from './integer-math';

/** Default number of recent months averaged into a baseline. */
export const DEFAULT_BASELINE_MONTHS = 3;

export interface BaselineMonths {
  months: IsoMonth[];
  /**
   * True when the only data is the current, unfinished month. Averages then understate a full
   * month and must be labeled as preliminary.
   */
  isPartial: boolean;
}

/**
 * Chooses which months to average: the most recent completed months that have data, up to
 * `maxMonths`. The current month is used only when it is the only month with data.
 */
export function selectBaselineMonths(
  monthsWithData: readonly IsoMonth[],
  currentMonth: IsoMonth,
  maxMonths = DEFAULT_BASELINE_MONTHS,
): BaselineMonths {
  const sorted = [...new Set(monthsWithData)].sort().reverse();
  const completed = sorted.filter((month) => month < currentMonth).slice(0, maxMonths);
  if (completed.length > 0) return { months: completed.sort(), isPartial: false };
  return { months: sorted.includes(currentMonth) ? [currentMonth] : [], isPartial: true };
}

export interface CategoryBaseline {
  categoryId: string;
  /** Average net monthly spend (outflows minus refunds), rounded to the nearest minor unit. */
  averageSpendMinor: MinorUnits;
}

/**
 * A typical month derived from history. All values are estimates (averages) and must be
 * presented as such; they are never treated as actual results.
 */
export interface SpendingBaseline {
  currency: CurrencyCode;
  months: IsoMonth[];
  isPartial: boolean;
  averageIncomeMinor: MinorUnits;
  averageExpensesMinor: MinorUnits;
  /** `averageIncomeMinor - averageExpensesMinor`: what is left to save in a typical month. */
  averageSurplusMinor: MinorUnits;
  /** Categorized spending, largest first. */
  categories: CategoryBaseline[];
  /** Uncategorized spending. Counted in expenses but never proposed for reduction. */
  uncategorizedSpendMinor: MinorUnits;
}

/** Averages income, expenses, and per-category spending over the chosen months. */
export function computeBaseline(
  entries: readonly CashFlowEntry[],
  { months, isPartial }: BaselineMonths,
  currency: CurrencyCode,
): SpendingBaseline {
  const monthSet = new Set(months);
  const inRange = entries.filter((entry) => monthSet.has(entry.date.slice(0, 7)));
  const count = Math.max(1, months.length);

  const cashFlow = summarizeCashFlow(inRange, currency);
  const averageIncomeMinor = roundDiv(cashFlow.incomeMinor, count);
  const averageExpensesMinor = roundDiv(cashFlow.expensesMinor, count);

  let uncategorizedSpendMinor = 0;
  const categories: CategoryBaseline[] = [];
  for (const row of spendingByCategory(inRange, currency)) {
    const averageSpendMinor = roundDiv(row.spentMinor, count);
    if (row.categoryId === null) uncategorizedSpendMinor = averageSpendMinor;
    else if (averageSpendMinor > 0)
      categories.push({ categoryId: row.categoryId, averageSpendMinor });
  }

  return {
    currency,
    months: months.length > 0 ? [...months] : [],
    isPartial,
    averageIncomeMinor,
    averageExpensesMinor,
    averageSurplusMinor: averageIncomeMinor - averageExpensesMinor,
    categories,
    uncategorizedSpendMinor,
  };
}

export interface BaselineAdjustments {
  /** Monthly change in income, e.g. -50000 for a $500 pay cut. */
  incomeDeltaMinor?: MinorUnits;
  /** Monthly change in spending per category, e.g. { rent: 10000 } for a $100 rent increase. */
  categoryDeltasMinor?: Readonly<Record<string, MinorUnits>>;
}

/**
 * Applies a what-if scenario to a baseline. Spending in a category never drops below zero.
 * The result is hypothetical and must never be stored as actual data.
 */
export function applyWhatIf(
  baseline: SpendingBaseline,
  { incomeDeltaMinor = 0, categoryDeltasMinor = {} }: BaselineAdjustments,
): SpendingBaseline {
  const known = new Set(baseline.categories.map((c) => c.categoryId));
  // Track the change actually applied (after clamping at zero) so totals shift by exactly that.
  let appliedExpenseDelta = 0;
  const categories = baseline.categories.map((category) => {
    const next = Math.max(
      0,
      category.averageSpendMinor + (categoryDeltasMinor[category.categoryId] ?? 0),
    );
    appliedExpenseDelta += next - category.averageSpendMinor;
    return { ...category, averageSpendMinor: next };
  });
  // A what-if can add spending to a category that has no history yet.
  for (const [categoryId, delta] of Object.entries(categoryDeltasMinor)) {
    if (!known.has(categoryId) && delta > 0) {
      categories.push({ categoryId, averageSpendMinor: delta });
      appliedExpenseDelta += delta;
    }
  }

  const averageIncomeMinor = Math.max(0, baseline.averageIncomeMinor + incomeDeltaMinor);
  const averageExpensesMinor = baseline.averageExpensesMinor + appliedExpenseDelta;
  return {
    ...baseline,
    averageIncomeMinor,
    averageExpensesMinor,
    averageSurplusMinor: averageIncomeMinor - averageExpensesMinor,
    categories: categories.filter((c) => c.averageSpendMinor > 0),
  };
}
