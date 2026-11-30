import type { CurrencyCode, IsoMonth, MinorUnits } from '@savora/finance-models';
import { type CashFlowEntry, spendingByCategory, summarizeCashFlow } from './cash-flow';
import { roundDiv } from './integer-math';

/** Default number of recent months averaged into a baseline. */
export const DEFAULT_BASELINE_MONTHS = 3;

/** Longer lookback used to recognize irregular (for example annual) expenses. */
export const IRREGULAR_LOOKBACK_MONTHS = 12;

/** Minimum history before a category can be judged irregular; fewer months could mislead. */
export const MIN_IRREGULAR_HISTORY_MONTHS = 6;

/**
 * A category is irregular when it has spending in at most this share of the lookback months,
 * such as an annual insurance premium (1 of 12) or quarterly bill (4 of 12).
 */
export const IRREGULAR_MAX_ACTIVE_SHARE = 0.5;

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
  /**
   * True when spending in this category is irregular. `averageSpendMinor` is then the amount to
   * set aside each month (lookback total ÷ lookback months), not a recent average.
   */
  irregular: boolean;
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

export interface IrregularSpending {
  categoryId: string;
  /** Monthly set-aside: lookback total ÷ lookback months. */
  monthlyMinor: MinorUnits;
  /** Months in the lookback with spending in this category. */
  activeMonths: number;
  lookbackMonths: number;
}

/**
 * Finds categories with spending in at most half of the lookback months and returns what to set
 * aside for them each month. Needs at least {@link MIN_IRREGULAR_HISTORY_MONTHS} of history.
 *
 * A category with spending in every one of the `recentMonths` (two or more) is treated as an
 * ongoing expense even if it is new, so a subscription started two months ago is not mistaken
 * for an occasional one and understated.
 */
export function detectIrregularSpending(
  entries: readonly CashFlowEntry[],
  lookbackMonths: readonly IsoMonth[],
  currency: CurrencyCode,
  recentMonths: readonly IsoMonth[] = [],
): IrregularSpending[] {
  if (lookbackMonths.length < MIN_IRREGULAR_HISTORY_MONTHS) return [];
  const results: IrregularSpending[] = [];
  const perMonth = new Map<string, Map<IsoMonth, MinorUnits>>();
  for (const month of lookbackMonths) {
    const monthEntries = entries.filter((entry) => entry.date.startsWith(`${month}-`));
    for (const row of spendingByCategory(monthEntries, currency)) {
      if (row.categoryId === null) continue;
      const byMonth = perMonth.get(row.categoryId) ?? new Map<IsoMonth, MinorUnits>();
      byMonth.set(month, row.spentMinor);
      perMonth.set(row.categoryId, byMonth);
    }
  }
  for (const [categoryId, byMonth] of perMonth) {
    const activeMonths = byMonth.size;
    if (activeMonths / lookbackMonths.length > IRREGULAR_MAX_ACTIVE_SHARE) continue;
    if (recentMonths.length >= 2 && recentMonths.every((month) => byMonth.has(month))) continue;
    const total = [...byMonth.values()].reduce((sum, value) => sum + value, 0);
    results.push({
      categoryId,
      monthlyMinor: roundDiv(total, lookbackMonths.length),
      activeMonths,
      lookbackMonths: lookbackMonths.length,
    });
  }
  return results.sort((a, b) => a.categoryId.localeCompare(b.categoryId));
}

/**
 * Averages income, expenses, and per-category spending over the chosen months.
 *
 * With `lookbackMonths` (and matching entries), irregular categories are smoothed: their recent
 * average is replaced by the monthly set-aside from {@link detectIrregularSpending}, and total
 * expenses shift by exactly that difference. Without it, every category uses the recent average.
 */
export function computeBaseline(
  entries: readonly CashFlowEntry[],
  { months, isPartial }: BaselineMonths,
  currency: CurrencyCode,
  { lookbackMonths = [] }: { lookbackMonths?: readonly IsoMonth[] } = {},
): SpendingBaseline {
  const monthSet = new Set(months);
  const inRange = entries.filter((entry) => monthSet.has(entry.date.slice(0, 7)));
  const count = Math.max(1, months.length);

  const cashFlow = summarizeCashFlow(inRange, currency);
  const averageIncomeMinor = roundDiv(cashFlow.incomeMinor, count);
  let averageExpensesMinor = roundDiv(cashFlow.expensesMinor, count);

  let uncategorizedSpendMinor = 0;
  const recent = new Map<string, MinorUnits>();
  for (const row of spendingByCategory(inRange, currency)) {
    const averageSpendMinor = roundDiv(row.spentMinor, count);
    if (row.categoryId === null) uncategorizedSpendMinor = averageSpendMinor;
    else recent.set(row.categoryId, averageSpendMinor);
  }

  const irregular = new Map(
    detectIrregularSpending(entries, lookbackMonths, currency, months).map((i) => [
      i.categoryId,
      i.monthlyMinor,
    ]),
  );
  for (const [categoryId, monthlyMinor] of irregular) {
    averageExpensesMinor += monthlyMinor - (recent.get(categoryId) ?? 0);
  }

  const categories: CategoryBaseline[] = [...new Set([...recent.keys(), ...irregular.keys()])]
    .map((categoryId) => ({
      categoryId,
      averageSpendMinor: irregular.get(categoryId) ?? recent.get(categoryId) ?? 0,
      irregular: irregular.has(categoryId),
    }))
    .filter((category) => category.averageSpendMinor > 0)
    .sort(
      (a, b) =>
        b.averageSpendMinor - a.averageSpendMinor || a.categoryId.localeCompare(b.categoryId),
    );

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
      categories.push({ categoryId, averageSpendMinor: delta, irregular: false });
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
