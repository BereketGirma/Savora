import {
  type Account,
  AccountSchema,
  type AccountType,
  type CurrencyCode,
  type MinorUnits,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { NotFoundError, parseOrThrow } from '../errors';

interface AccountRow {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  opening_balance_minor: number;
  created_at: string;
}

export interface AccountWithBalance extends Account {
  /** Opening balance plus all posted transactions, summed exactly in SQLite's 64-bit integers. */
  balanceMinor: MinorUnits;
  transactionCount: number;
}

export interface AccountInput {
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  openingBalanceMinor: MinorUnits;
}

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    currency: row.currency,
    openingBalanceMinor: row.opening_balance_minor,
    createdAt: row.created_at,
  };
}

export function createAccountRepository(db: SqlDriver, deps: DbDeps) {
  return {
    async list(): Promise<AccountWithBalance[]> {
      const rows = await db.all<AccountRow & { balance_minor: number; transaction_count: number }>(
        `SELECT a.*,
                a.opening_balance_minor + COALESCE(SUM(t.amount_minor), 0) AS balance_minor,
                COUNT(t.id) AS transaction_count
           FROM accounts a
           LEFT JOIN transactions t ON t.account_id = a.id
          GROUP BY a.id
          ORDER BY a.created_at, a.name`,
      );
      return rows.map((row) => ({
        ...toAccount(row),
        balanceMinor: row.balance_minor,
        transactionCount: row.transaction_count,
      }));
    },

    async get(id: string): Promise<Account> {
      const row = await db.first<AccountRow>('SELECT * FROM accounts WHERE id = ?', [id]);
      if (!row) throw new NotFoundError('Account');
      return toAccount(row);
    },

    async create(input: AccountInput): Promise<Account> {
      const account = parseOrThrow(() =>
        AccountSchema.parse({ ...input, id: deps.generateId(), createdAt: deps.now() }),
      );
      await db.run(
        `INSERT INTO accounts (id, name, type, currency, opening_balance_minor, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          account.id,
          account.name,
          account.type,
          account.currency,
          account.openingBalanceMinor,
          account.createdAt,
        ],
      );
      return account;
    },

    /** Currency is fixed after creation because existing transactions are recorded in it. */
    async update(id: string, input: Omit<AccountInput, 'currency'>): Promise<Account> {
      const existing = await this.get(id);
      const account = parseOrThrow(() => AccountSchema.parse({ ...existing, ...input }));
      await db.run(
        'UPDATE accounts SET name = ?, type = ?, opening_balance_minor = ? WHERE id = ?',
        [account.name, account.type, account.openingBalanceMinor, id],
      );
      return account;
    },

    /**
     * Deletes the account and all of its transactions. Transfers into other accounts lose their
     * counterpart, so their surviving legs are converted back to ordinary transactions.
     */
    async delete(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.run(
          `UPDATE transactions SET transfer_group_id = NULL
            WHERE account_id <> ?
              AND transfer_group_id IN (
                SELECT transfer_group_id FROM transactions
                 WHERE account_id = ? AND transfer_group_id IS NOT NULL)`,
          [id, id],
        );
        const result = await tx.run('DELETE FROM accounts WHERE id = ?', [id]);
        if (result.changes === 0) throw new NotFoundError('Account');
      });
    },
  };
}

export type AccountRepository = ReturnType<typeof createAccountRepository>;
