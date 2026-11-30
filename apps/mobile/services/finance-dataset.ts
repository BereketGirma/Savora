import type { AccountWithBalance } from '@savora/finance-db';
import type {
  Category,
  CurrencyCode,
  IsoMonth,
  SavingsGoal,
  Transaction,
} from '@savora/finance-models';

/**
 * Everything the dashboard needs, regardless of where it came from.
 * `source` travels with the data so the UI can always label demo figures as such.
 */
export interface FinanceDataset {
  source: 'demo' | 'local';
  currency: CurrencyCode;
  /** The calendar month the dashboard summarizes. */
  month: IsoMonth;
  accounts: readonly Pick<AccountWithBalance, 'id' | 'type' | 'currency' | 'balanceMinor'>[];
  categories: readonly Category[];
  /** Transactions within `month` in `currency`. */
  transactions: readonly Transaction[];
  goals: readonly SavingsGoal[];
  /** Transactions in `month` left out because they use another currency (no FX conversion). */
  excludedOtherCurrencyCount: number;
}
