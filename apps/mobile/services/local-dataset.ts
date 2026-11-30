import type { Repositories } from '@savora/finance-db';
import type { CurrencyCode } from '@savora/finance-models';
import { monthRange } from './dates';
import type { FinanceDataset } from './finance-dataset';

/** Currency with the most accounts; ties go to the earliest-created account. */
function primaryCurrency(accounts: readonly { currency: CurrencyCode }[]): CurrencyCode | null {
  const counts = new Map<CurrencyCode, number>();
  for (const { currency } of accounts) counts.set(currency, (counts.get(currency) ?? 0) + 1);
  let best: CurrencyCode | null = null;
  for (const [currency, count] of counts) {
    if (best === null || count > counts.get(best)!) best = currency;
  }
  return best;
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
  const [categories, monthTransactions] = await Promise.all([
    repos.categories.list(),
    repos.transactions.listInRange(from, to),
  ]);
  const transactions = monthTransactions.filter((t) => t.currency === currency);

  return {
    source: 'local',
    currency,
    month,
    accounts,
    categories,
    transactions,
    goals: [],
    excludedOtherCurrencyCount: monthTransactions.length - transactions.length,
  };
}
