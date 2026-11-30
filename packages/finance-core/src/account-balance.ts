import type { Account, MinorUnits, Transaction } from '@savora/finance-models';
import { CurrencyMismatchError } from './cash-flow';
import { addMinor } from './money';

/**
 * Current balance of an account: opening balance plus every transaction posted to it,
 * including transfers (which do change an individual account's balance).
 */
export function accountBalanceMinor(
  account: Pick<Account, 'id' | 'currency' | 'openingBalanceMinor'>,
  transactions: readonly Pick<Transaction, 'accountId' | 'amountMinor' | 'currency'>[],
): MinorUnits {
  let balance = account.openingBalanceMinor;
  for (const transaction of transactions) {
    if (transaction.accountId !== account.id) continue;
    if (transaction.currency !== account.currency) {
      throw new CurrencyMismatchError(account.currency, transaction.currency);
    }
    balance = addMinor(balance, transaction.amountMinor);
  }
  return balance;
}
