import { parseAmountToMinor } from '@savora/finance-core';
import {
  type BankAccount,
  BankAccountSchema,
  type BankTransaction,
  BankTransactionSchema,
  CurrencyCodeSchema,
  type SyncResponse,
} from '@savora/finance-models';
import type { PlaidAccount, PlaidSync, PlaidTransaction } from './plaid';

/**
 * Converts a Plaid decimal amount to integer minor units without floating-point arithmetic:
 * the number is serialized (JavaScript prints the shortest exact decimal) and parsed as text.
 */
export function plaidAmountToMinor(amount: number, currency: string): number | null {
  if (!Number.isFinite(amount)) return null;
  const parsed = parseAmountToMinor(String(amount), currency);
  return parsed.ok ? parsed.value : null;
}

const ACCOUNT_TYPES = new Set(['depository', 'credit', 'loan', 'investment']);

/** Plaid account → Savora contract. Debts (credit, loan) get negative balances. */
export function translateAccount(account: PlaidAccount): BankAccount | null {
  const currency = account.balances.iso_currency_code ?? null;
  if (!currency || !CurrencyCodeSchema.safeParse(currency).success) return null;
  const type = ACCOUNT_TYPES.has(account.type) ? (account.type as BankAccount['type']) : 'other';
  const current = account.balances.current;
  const balance =
    current === null || current === undefined ? null : plaidAmountToMinor(current, currency);
  const parsed = BankAccountSchema.safeParse({
    accountId: account.account_id,
    name: (account.official_name ?? account.name).slice(0, 200) || 'Account',
    mask: account.mask ?? null,
    type,
    subtype: account.subtype ?? null,
    currency,
    currentBalanceMinor:
      balance === null ? null : type === 'credit' || type === 'loan' ? -balance : balance,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * Plaid transaction → Savora contract: sign flipped (Plaid positive = money out), amount in minor
 * units, the authorized date when known. Returns `null` for transactions Savora can't represent
 * exactly (unofficial currencies, zero amounts).
 */
export function translateTransaction(transaction: PlaidTransaction): BankTransaction | null {
  const currency = transaction.iso_currency_code ?? null;
  if (!currency) return null;
  const minor = plaidAmountToMinor(transaction.amount, currency);
  if (minor === null || minor === 0) return null;
  const parsed = BankTransactionSchema.safeParse({
    transactionId: transaction.transaction_id,
    accountId: transaction.account_id,
    date: transaction.authorized_date ?? transaction.date,
    description:
      (transaction.merchant_name ?? transaction.name ?? 'Bank transaction').trim().slice(0, 500) ||
      'Bank transaction',
    amountMinor: -minor,
    currency,
    pending: transaction.pending,
  });
  return parsed.success ? parsed.data : null;
}

export function translateSync(sync: PlaidSync): SyncResponse {
  const keep = (list: PlaidTransaction[]) =>
    list.map(translateTransaction).filter((t): t is BankTransaction => t !== null);
  return {
    added: keep(sync.added),
    modified: keep(sync.modified),
    removed: sync.removed.map((r) => ({ transactionId: r.transaction_id })),
    nextCursor: sync.next_cursor,
    hasMore: sync.has_more,
  };
}
