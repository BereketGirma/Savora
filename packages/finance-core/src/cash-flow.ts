import type { CurrencyCode, IsoMonth, MinorUnits, Transaction } from '@savora/finance-models';
import { addMinor, assertMinorUnits } from './money';

/** The subset of a transaction needed for cash-flow math. */
export type CashFlowEntry = Pick<
  Transaction,
  'amountMinor' | 'currency' | 'transferGroupId' | 'categoryId' | 'date'
>;

export interface CashFlowSummary {
  currency: CurrencyCode;
  /** Total inflows, excluding transfers between the user's own accounts. */
  incomeMinor: MinorUnits;
  /** Total outflows as a positive magnitude, excluding transfers. */
  expensesMinor: MinorUnits;
  /** `incomeMinor - expensesMinor`. Negative when spending exceeds income. */
  netMinor: MinorUnits;
}

export interface CategorySpending {
  categoryId: string | null;
  spentMinor: MinorUnits;
}

export class CurrencyMismatchError extends Error {
  constructor(expected: CurrencyCode, received: CurrencyCode) {
    super(`Cannot combine ${received} with ${expected} amounts without an explicit conversion`);
    this.name = 'CurrencyMismatchError';
  }
}

/** Transfers move money between the user's own accounts and are neither income nor spending. */
export function isTransfer(entry: Pick<CashFlowEntry, 'transferGroupId'>): boolean {
  return entry.transferGroupId !== null;
}

function assertCurrency(entry: CashFlowEntry, currency: CurrencyCode): void {
  if (entry.currency !== currency) {
    throw new CurrencyMismatchError(currency, entry.currency);
  }
}

export function summarizeCashFlow(
  entries: readonly CashFlowEntry[],
  currency: CurrencyCode,
): CashFlowSummary {
  let incomeMinor = 0;
  let expensesMinor = 0;

  for (const entry of entries) {
    assertCurrency(entry, currency);
    assertMinorUnits(entry.amountMinor);
    if (isTransfer(entry)) continue;

    if (entry.amountMinor > 0) {
      incomeMinor = addMinor(incomeMinor, entry.amountMinor);
    } else {
      expensesMinor = addMinor(expensesMinor, -entry.amountMinor);
    }
  }

  return { currency, incomeMinor, expensesMinor, netMinor: addMinor(incomeMinor, -expensesMinor) };
}

/**
 * Net outflow per category, largest first. Refunds within a category reduce its total;
 * categories whose net is not an outflow (e.g. salary) are omitted.
 */
export function spendingByCategory(
  entries: readonly CashFlowEntry[],
  currency: CurrencyCode,
): CategorySpending[] {
  const totals = new Map<string | null, MinorUnits>();

  for (const entry of entries) {
    assertCurrency(entry, currency);
    if (isTransfer(entry)) continue;
    totals.set(entry.categoryId, addMinor(totals.get(entry.categoryId) ?? 0, -entry.amountMinor));
  }

  return [...totals.entries()]
    .map(([categoryId, spentMinor]) => ({ categoryId, spentMinor }))
    .filter((row) => row.spentMinor > 0)
    .sort((a, b) => b.spentMinor - a.spentMinor);
}

/** Entries whose date falls within the given calendar month. */
export function entriesInMonth<T extends Pick<CashFlowEntry, 'date'>>(
  entries: readonly T[],
  month: IsoMonth,
): T[] {
  return entries.filter((entry) => entry.date.startsWith(`${month}-`));
}

/**
 * Share of income kept after expenses, in [-∞, 1]. Returns `null` when there is no income,
 * because a rate is undefined rather than 0% in that case. Display-only; not used for money math.
 */
export function savingsRate(summary: CashFlowSummary): number | null {
  if (summary.incomeMinor <= 0) return null;
  return summary.netMinor / summary.incomeMinor;
}
