import type { Category } from '@savora/finance-models';

type DefaultCategory = Omit<Category, 'id'>;

/**
 * Starting categories. These are configuration, not financial data, and users can edit them.
 * `disruptionWeight` (0–10) feeds the Phase 3 optimizer: higher = more painful to cut.
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  {
    name: 'Salary',
    type: 'income',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 0,
  },
  {
    name: 'Other Income',
    type: 'income',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 0,
  },
  {
    name: 'Rent & Housing',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 10,
  },
  {
    name: 'Utilities',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 8,
  },
  {
    name: 'Groceries',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 7,
  },
  {
    name: 'Transportation',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 6,
  },
  {
    name: 'Phone & Internet',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 6,
  },
  {
    name: 'Insurance',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 9,
  },
  {
    name: 'Health',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 8,
  },
  {
    name: 'Debt Payments',
    type: 'expense',
    isEssential: true,
    minimumSpendMinor: null,
    disruptionWeight: 9,
  },
  {
    name: 'Dining Out',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 3,
  },
  {
    name: 'Entertainment',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 2,
  },
  {
    name: 'Subscriptions',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 2,
  },
  {
    name: 'Shopping',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 3,
  },
  {
    name: 'Travel',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 3,
  },
  {
    name: 'Personal Care',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 4,
  },
  {
    name: 'Gifts & Donations',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 4,
  },
  {
    name: 'Other',
    type: 'expense',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 5,
  },
  {
    name: 'Transfer',
    type: 'transfer',
    isEssential: false,
    minimumSpendMinor: null,
    disruptionWeight: 0,
  },
];
