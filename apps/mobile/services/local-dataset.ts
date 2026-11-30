import type { Repositories } from '@savora/finance-db';
import type { CurrencyCode, SavingsGoal } from '@savora/finance-models';
import { monthRange } from './dates';
import type { FinanceDataset } from './finance-dataset';

/** Currency with the most accounts; ties go to the earliest-created account. */
export function primaryCurrency(
  accounts: readonly { currency: CurrencyCode }[],
): CurrencyCode | null {
  const counts = new Map<CurrencyCode, number>();
  for (const { currency } of accounts) counts.set(currency, (counts.get(currency) ?? 0) + 1);
  let best: CurrencyCode | null = null;
  for (const [currency, count] of counts) {
    if (best === null || count > counts.get(best)!) best = currency;
  }
  return best;
}

/**
 * Amount saved toward a goal: the linked account's balance (never below zero) when the goal is
 * linked, otherwise the amount the user entered.
 */
export function savedAmountMinor(
  goal: Pick<SavingsGoal, 'currentAmountMinor' | 'linkedAccountId'>,
  accounts: readonly { id: string; balanceMinor: number }[],
): number {
  if (!goal.linkedAccountId) return goal.currentAmountMinor;
  const account = accounts.find((a) => a.id === goal.linkedAccountId);
  return account ? Math.max(0, account.balanceMinor) : goal.currentAmountMinor;
}

/**
 * Loads the user's real data for the dashboard: the most recent month that has transactions.
 * Returns `null` when there is nothing to summarize yet.
 */
export async function loadLocalDataset(repos: Repositories): Promise<FinanceDataset | null> {
  const [accounts, latestDate] = await Promise.all([
    repos.accounts.list(),
    repos.transactions.latestDate(),
  ]);
  const currency = primaryCurrency(accounts);
  if (!currency || !latestDate) return null;

  const month = latestDate.slice(0, 7);
  const { from, to } = monthRange(month);
  const [categories, monthTransactions, goals] = await Promise.all([
    repos.categories.list(),
    repos.transactions.listInRange(from, to),
    repos.savingsGoals.list(),
  ]);
  const transactions = monthTransactions.filter((t) => t.currency === currency);

  return {
    source: 'local',
    currency,
    month,
    accounts,
    categories,
    transactions,
    goals: goals.map((goal) => ({ ...goal, currentAmountMinor: savedAmountMinor(goal, accounts) })),
    excludedOtherCurrencyCount: monthTransactions.length - transactions.length,
  };
}
