import { describe, expect, it } from 'vitest';
import { accountBalanceMinor } from './account-balance';
import { CurrencyMismatchError } from './cash-flow';

const account = { id: 'savings', currency: 'USD', openingBalanceMinor: 100_000 };

describe('accountBalanceMinor', () => {
  it('adds only the transactions posted to the account', () => {
    expect(
      accountBalanceMinor(account, [
        { accountId: 'savings', amountMinor: 50_000, currency: 'USD' },
        { accountId: 'savings', amountMinor: -2_500, currency: 'USD' },
        { accountId: 'checking', amountMinor: -99_999, currency: 'USD' },
      ]),
    ).toBe(147_500);
  });

  it('returns the opening balance with no transactions', () => {
    expect(accountBalanceMinor(account, [])).toBe(100_000);
  });

  it('refuses transactions in another currency', () => {
    expect(() =>
      accountBalanceMinor(account, [{ accountId: 'savings', amountMinor: 1, currency: 'EUR' }]),
    ).toThrow(CurrencyMismatchError);
  });
});
