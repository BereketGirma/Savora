import type {
  Account,
  Category,
  CurrencyCode,
  IsoMonth,
  SavingsGoal,
  Transaction,
} from '@savora/finance-models';

/**
 * Everything the dashboard needs, regardless of where it came from.
 * `source` travels with the data so the UI can always label demo figures as such.
 * Phase 2 adds a `'local'` source backed by the encrypted on-device database.
 */
export interface FinanceDataset {
  source: 'demo';
  currency: CurrencyCode;
  /** The calendar month the dashboard summarizes. */
  month: IsoMonth;
  accounts: readonly Account[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  goals: readonly SavingsGoal[];
}
