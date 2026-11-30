import { accountBalanceMinor } from '@savora/finance-core';
import type { Account, Category, SavingsGoal, Transaction } from '@savora/finance-models';
import type { FinanceDataset } from '../services/finance-dataset';

/**
 * SAMPLE DATA FOR UI DEVELOPMENT ONLY.
 *
 * This module is fictional and in-memory. It must never be written to the user's database or
 * mixed with real records. Any screen that renders it must show the demo-data banner.
 * The figures mirror the product brief: $3,200 income and $2,450 of expenses per month.
 */

const CURRENCY = 'USD';
const CREATED_AT = '2026-11-01T00:00:00Z';

/** Deterministic, schema-valid UUIDs so demo records are recognizable. */
function demoId(n: number): string {
  return `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
}

const accounts: Account[] = [
  {
    id: demoId(1),
    name: 'Everyday Checking',
    type: 'checking',
    currency: CURRENCY,
    openingBalanceMinor: 180_000,
    createdAt: CREATED_AT,
  },
  {
    id: demoId(2),
    name: 'Savings',
    type: 'savings',
    currency: CURRENCY,
    openingBalanceMinor: 100_000,
    createdAt: CREATED_AT,
  },
];
const [checking, savings] = [demoId(1), demoId(2)];

type CategorySeed = Pick<Category, 'name' | 'type' | 'isEssential' | 'disruptionWeight'> &
  Partial<Pick<Category, 'minimumSpendMinor'>>;

const categorySeeds: Record<string, CategorySeed> = {
  salary: { name: 'Salary', type: 'income', isEssential: false, disruptionWeight: 0 },
  rent: {
    name: 'Rent',
    type: 'expense',
    isEssential: true,
    disruptionWeight: 10,
    minimumSpendMinor: 140_000,
  },
  groceries: {
    name: 'Groceries',
    type: 'expense',
    isEssential: true,
    disruptionWeight: 7,
    minimumSpendMinor: 30_000,
  },
  utilities: { name: 'Utilities', type: 'expense', isEssential: true, disruptionWeight: 8 },
  phoneInternet: {
    name: 'Phone & Internet',
    type: 'expense',
    isEssential: true,
    disruptionWeight: 6,
  },
  transport: { name: 'Transportation', type: 'expense', isEssential: true, disruptionWeight: 6 },
  dining: { name: 'Dining Out', type: 'expense', isEssential: false, disruptionWeight: 3 },
  subscriptions: {
    name: 'Subscriptions',
    type: 'expense',
    isEssential: false,
    disruptionWeight: 2,
  },
  shopping: { name: 'Shopping', type: 'expense', isEssential: false, disruptionWeight: 3 },
  transfer: { name: 'Transfer', type: 'transfer', isEssential: false, disruptionWeight: 0 },
};

const categoryIds = Object.fromEntries(
  Object.keys(categorySeeds).map((key, index) => [key, demoId(100 + index)]),
) as Record<keyof typeof categorySeeds, string>;

const categories: Category[] = Object.entries(categorySeeds).map(([key, seed]) => ({
  id: categoryIds[key]!,
  minimumSpendMinor: null,
  ...seed,
}));

type TransactionSeed = [
  date: string,
  description: string,
  amountMinor: number,
  category: keyof typeof categorySeeds,
  accountId?: string,
  transferGroupId?: string,
];

const transferGroup = demoId(900);

const transactionSeeds: TransactionSeed[] = [
  ['2026-11-01', 'Payroll deposit', 160_000, 'salary'],
  ['2026-11-15', 'Payroll deposit', 160_000, 'salary'],
  ['2026-11-01', 'Rent — Maple Apartments', -140_000, 'rent'],
  ['2026-11-04', 'Fresh Market', -12_850, 'groceries'],
  ['2026-11-11', 'Fresh Market', -10_420, 'groceries'],
  ['2026-11-18', 'Corner Grocer', -9_630, 'groceries'],
  ['2026-11-25', 'Fresh Market', -9_100, 'groceries'],
  ['2026-11-06', 'City Power & Water', -13_000, 'utilities'],
  ['2026-11-08', 'Mobile & home internet', -11_000, 'phoneInternet'],
  ['2026-11-03', 'Transit pass', -9_000, 'transport'],
  ['2026-11-20', 'Fuel', -5_000, 'transport'],
  ['2026-11-09', 'Noodle House', -4_250, 'dining'],
  ['2026-11-16', 'Coffee & pastries', -2_750, 'dining'],
  ['2026-11-22', 'Pizza night', -8_000, 'dining'],
  ['2026-11-12', 'Video streaming', -1_799, 'subscriptions'],
  ['2026-11-12', 'Music streaming', -1_199, 'subscriptions'],
  ['2026-11-19', 'Cloud storage', -1_502, 'subscriptions'],
  ['2026-11-21', 'Home goods', -5_500, 'shopping'],
  ['2026-11-16', 'Transfer to Savings', -50_000, 'transfer', checking, transferGroup],
  ['2026-11-16', 'Transfer from Checking', 50_000, 'transfer', savings, transferGroup],
];

const transactions: Transaction[] = transactionSeeds.map(
  ([date, description, amountMinor, category, accountId = checking, transferGroupId], index) => ({
    id: demoId(1_000 + index),
    accountId,
    categoryId: categoryIds[category]!,
    date,
    description,
    amountMinor,
    currency: CURRENCY,
    merchant: null,
    source: 'manual',
    externalTransactionId: null,
    transferGroupId: transferGroupId ?? null,
    createdAt: CREATED_AT,
  }),
);

const goals: SavingsGoal[] = [
  {
    id: demoId(500),
    name: 'Emergency Fund',
    targetAmountMinor: 500_000,
    currentAmountMinor: 150_000,
    currency: CURRENCY,
    deadline: '2027-11-30',
    priority: 'high',
    monthlyContributionMinor: null,
    linkedAccountId: null,
    createdAt: CREATED_AT,
  },
];

export const demoDataset: FinanceDataset = {
  source: 'demo',
  currency: CURRENCY,
  month: '2026-11',
  accounts: accounts.map((account) => ({
    ...account,
    balanceMinor: accountBalanceMinor(account, transactions),
  })),
  categories,
  transactions,
  goals,
  excludedOtherCurrencyCount: 0,
};
