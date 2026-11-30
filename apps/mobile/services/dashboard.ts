import {
  accountBalanceMinor,
  type CashFlowSummary,
  entriesInMonth,
  type GoalProgress,
  goalProgress,
  savingsRate,
  spendingByCategory,
  summarizeCashFlow,
  sumMinor,
} from '@savora/finance-core';
import type { CurrencyCode, IsoMonth, MinorUnits, SavingsGoal } from '@savora/finance-models';
import type { FinanceDataset } from './finance-dataset';

export interface DashboardCategoryRow {
  key: string;
  name: string;
  spentMinor: MinorUnits;
  share: number;
  isEssential: boolean;
}

export interface DashboardGoal {
  goal: SavingsGoal;
  progress: GoalProgress;
}

export interface DashboardModel {
  source: FinanceDataset['source'];
  currency: CurrencyCode;
  month: IsoMonth;
  cashFlow: CashFlowSummary;
  /** `null` when there is no income in the period. */
  savingsRate: number | null;
  /** Sum of balances across savings-type accounts. */
  currentSavingsMinor: MinorUnits;
  categories: DashboardCategoryRow[];
  goals: DashboardGoal[];
}

const UNCATEGORIZED = 'Uncategorized';

/** Pure view-model builder: all figures come from deterministic finance-core functions. */
export function buildDashboard(dataset: FinanceDataset): DashboardModel {
  const { currency, month } = dataset;
  const monthEntries = entriesInMonth(dataset.transactions, month);
  const cashFlow = summarizeCashFlow(monthEntries, currency);
  const categoryNames = new Map(dataset.categories.map((c) => [c.id, c]));

  const categories = spendingByCategory(monthEntries, currency).map(
    ({ categoryId, spentMinor }) => {
      const category = categoryId === null ? undefined : categoryNames.get(categoryId);
      return {
        key: categoryId ?? 'uncategorized',
        name: category?.name ?? UNCATEGORIZED,
        spentMinor,
        share: cashFlow.expensesMinor > 0 ? spentMinor / cashFlow.expensesMinor : 0,
        isEssential: category?.isEssential ?? false,
      };
    },
  );

  const currentSavingsMinor = sumMinor(
    dataset.accounts
      .filter((account) => account.type === 'savings')
      .map((account) => accountBalanceMinor(account, dataset.transactions)),
  );

  return {
    source: dataset.source,
    currency,
    month,
    cashFlow,
    savingsRate: savingsRate(cashFlow),
    currentSavingsMinor,
    categories,
    goals: dataset.goals.map((goal) => ({ goal, progress: goalProgress(goal) })),
  };
}

/** "2026-11" → "November 2026". */
export function formatMonth(month: IsoMonth, locale = 'en-US'): string {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthIndex - 1, 1)));
}

/** "2027-11-30" → "Nov 30, 2027". Parsed as UTC so the calendar date never shifts by time zone. */
export function formatIsoDate(date: string, locale = 'en-US'): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
