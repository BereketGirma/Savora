import {
  type IsoDate,
  type MinorUnits,
  type Transaction,
  TransactionSchema,
  type TransactionSource,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver, SqlValue } from '../driver';
import { NotFoundError, parseOrThrow, ValidationError } from '../errors';

interface TransactionRow {
  id: string;
  account_id: string;
  category_id: string | null;
  date: string;
  description: string;
  amount_minor: number;
  currency: string;
  merchant: string | null;
  source: TransactionSource;
  external_transaction_id: string | null;
  transfer_group_id: string | null;
  created_at: string;
}

export interface TransactionListItem extends Transaction {
  accountName: string;
  categoryName: string | null;
}

export interface TransactionInput {
  accountId: string;
  categoryId: string | null;
  date: IsoDate;
  description: string;
  amountMinor: MinorUnits;
  merchant?: string | null;
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  /** Positive amount moved from `fromAccountId` to `toAccountId`. */
  amountMinor: MinorUnits;
  date: IsoDate;
  description: string;
}

export interface ImportDraftInput {
  date: IsoDate;
  description: string;
  amountMinor: MinorUnits;
  externalTransactionId: string | null;
  categoryId: string | null;
}

export interface TransactionQuery {
  accountId?: string;
  /** Case-insensitive match on description or merchant. */
  search?: string;
  limit?: number;
  offset?: number;
}

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    accountId: row.account_id,
    categoryId: row.category_id,
    date: row.date,
    description: row.description,
    amountMinor: row.amount_minor,
    currency: row.currency,
    merchant: row.merchant,
    source: row.source,
    externalTransactionId: row.external_transaction_id,
    transferGroupId: row.transfer_group_id,
    createdAt: row.created_at,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const INSERT_SQL = `INSERT INTO transactions (
  id, account_id, category_id, date, description, amount_minor, currency, merchant, source,
  external_transaction_id, transfer_group_id, created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

function insertParams(t: Transaction): SqlValue[] {
  return [
    t.id,
    t.accountId,
    t.categoryId,
    t.date,
    t.description,
    t.amountMinor,
    t.currency,
    t.merchant,
    t.source,
    t.externalTransactionId,
    t.transferGroupId,
    t.createdAt,
  ];
}

export function createTransactionRepository(db: SqlDriver, deps: DbDeps) {
  async function accountCurrency(tx: SqlDriver, accountId: string): Promise<string> {
    const row = await tx.first<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [
      accountId,
    ]);
    if (!row) throw new ValidationError('Choose an existing account');
    return row.currency;
  }

  async function getRow(tx: SqlDriver, id: string): Promise<TransactionRow> {
    const row = await tx.first<TransactionRow>('SELECT * FROM transactions WHERE id = ?', [id]);
    if (!row) throw new NotFoundError('Transaction');
    return row;
  }

  return {
    async list(query: TransactionQuery = {}): Promise<TransactionListItem[]> {
      const conditions: string[] = [];
      const params: SqlValue[] = [];
      if (query.accountId) {
        conditions.push('t.account_id = ?');
        params.push(query.accountId);
      }
      const search = query.search?.trim();
      if (search) {
        const pattern = `%${escapeLike(search)}%`;
        conditions.push("(t.description LIKE ? ESCAPE '\\' OR t.merchant LIKE ? ESCAPE '\\')");
        params.push(pattern, pattern);
      }
      const limit = Math.min(query.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
      params.push(limit, query.offset ?? 0);

      const rows = await db.all<
        TransactionRow & { account_name: string; category_name: string | null }
      >(
        `SELECT t.*, a.name AS account_name, c.name AS category_name
           FROM transactions t
           JOIN accounts a ON a.id = t.account_id
           LEFT JOIN categories c ON c.id = t.category_id
          ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
          ORDER BY t.date DESC, t.created_at DESC, t.id
          LIMIT ? OFFSET ?`,
        params,
      );
      return rows.map((row) => ({
        ...toTransaction(row),
        accountName: row.account_name,
        categoryName: row.category_name,
      }));
    },

    async get(id: string): Promise<Transaction> {
      return toTransaction(await getRow(db, id));
    },

    async create(input: TransactionInput): Promise<Transaction> {
      return db.transaction(async (tx) => {
        // Transactions always use their account's currency.
        const currency = await accountCurrency(tx, input.accountId);
        const transaction = parseOrThrow(() =>
          TransactionSchema.parse({
            ...input,
            id: deps.generateId(),
            merchant: input.merchant ?? null,
            currency,
            source: 'manual',
            externalTransactionId: null,
            transferGroupId: null,
            createdAt: deps.now(),
          }),
        );
        await tx.run(INSERT_SQL, insertParams(transaction));
        return transaction;
      });
    },

    /** Transfers are edited by deleting and recreating them, so both legs always stay in sync. */
    async update(id: string, input: TransactionInput): Promise<Transaction> {
      return db.transaction(async (tx) => {
        const existing = toTransaction(await getRow(tx, id));
        if (existing.transferGroupId) {
          throw new ValidationError('Transfers cannot be edited. Delete it and create a new one.');
        }
        const currency = await accountCurrency(tx, input.accountId);
        const transaction = parseOrThrow(() =>
          TransactionSchema.parse({
            ...existing,
            ...input,
            merchant: input.merchant ?? existing.merchant,
            currency,
          }),
        );
        await tx.run(
          `UPDATE transactions
              SET account_id = ?, category_id = ?, date = ?, description = ?, amount_minor = ?,
                  currency = ?, merchant = ?
            WHERE id = ?`,
          [
            transaction.accountId,
            transaction.categoryId,
            transaction.date,
            transaction.description,
            transaction.amountMinor,
            transaction.currency,
            transaction.merchant,
            id,
          ],
        );
        return transaction;
      });
    },

    /** Re-categorizes one or more transactions, e.g. "apply to all from this merchant". */
    async setCategory(ids: readonly string[], categoryId: string | null): Promise<number> {
      if (ids.length === 0) return 0;
      return db.transaction(async (tx) => {
        let changed = 0;
        for (const id of ids) {
          changed += (
            await tx.run('UPDATE transactions SET category_id = ? WHERE id = ?', [categoryId, id])
          ).changes;
        }
        return changed;
      });
    },

    /** Deleting either leg of a transfer deletes both. */
    async delete(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await getRow(tx, id);
        if (row.transfer_group_id) {
          await tx.run('DELETE FROM transactions WHERE transfer_group_id = ?', [
            row.transfer_group_id,
          ]);
        } else {
          await tx.run('DELETE FROM transactions WHERE id = ?', [id]);
        }
      });
    },

    /** Records money moving between two of the user's accounts as two linked legs. */
    async createTransfer(input: TransferInput): Promise<[Transaction, Transaction]> {
      if (input.fromAccountId === input.toAccountId) {
        throw new ValidationError('Choose two different accounts');
      }
      if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
        throw new ValidationError('Transfer amount must be greater than zero');
      }
      return db.transaction(async (tx) => {
        const fromCurrency = await accountCurrency(tx, input.fromAccountId);
        const toCurrency = await accountCurrency(tx, input.toAccountId);
        if (fromCurrency !== toCurrency) {
          throw new ValidationError('Transfers between different currencies are not supported yet');
        }
        const transferCategory = await tx.first<{ id: string }>(
          "SELECT id FROM categories WHERE type = 'transfer' ORDER BY name LIMIT 1",
        );
        const groupId = deps.generateId();
        const createdAt = deps.now();
        const legs = [
          { accountId: input.fromAccountId, amountMinor: -input.amountMinor },
          { accountId: input.toAccountId, amountMinor: input.amountMinor },
        ].map((leg) =>
          parseOrThrow(() =>
            TransactionSchema.parse({
              id: deps.generateId(),
              accountId: leg.accountId,
              categoryId: transferCategory?.id ?? null,
              date: input.date,
              description: input.description,
              amountMinor: leg.amountMinor,
              currency: fromCurrency,
              merchant: null,
              source: 'manual',
              externalTransactionId: null,
              transferGroupId: groupId,
              createdAt,
            }),
          ),
        ) as [Transaction, Transaction];
        for (const leg of legs) await tx.run(INSERT_SQL, insertParams(leg));
        return legs;
      });
    },

    /** Inserts reviewed import rows atomically: either every row is saved or none is. */
    async importDrafts(accountId: string, drafts: readonly ImportDraftInput[]): Promise<number> {
      return db.transaction(async (tx) => {
        const currency = await accountCurrency(tx, accountId);
        const createdAt = deps.now();
        for (const draft of drafts) {
          const transaction = parseOrThrow(() =>
            TransactionSchema.parse({
              ...draft,
              id: deps.generateId(),
              accountId,
              currency,
              merchant: null,
              source: 'csv_import',
              transferGroupId: null,
              createdAt,
            }),
          );
          await tx.run(INSERT_SQL, insertParams(transaction));
        }
        return drafts.length;
      });
    },

    /** Transactions in an account between two dates (inclusive), for duplicate detection. */
    async listForAccountInRange(
      accountId: string,
      from: IsoDate,
      to: IsoDate,
    ): Promise<Transaction[]> {
      const rows = await db.all<TransactionRow>(
        'SELECT * FROM transactions WHERE account_id = ? AND date BETWEEN ? AND ? ORDER BY date, created_at',
        [accountId, from, to],
      );
      return rows.map(toTransaction);
    },

    /** All transactions between two dates (inclusive), e.g. one calendar month for the dashboard. */
    async listInRange(from: IsoDate, to: IsoDate): Promise<Transaction[]> {
      const rows = await db.all<TransactionRow>(
        'SELECT * FROM transactions WHERE date BETWEEN ? AND ? ORDER BY date, created_at',
        [from, to],
      );
      return rows.map(toTransaction);
    },

    /** Calendar months (`YYYY-MM`) that contain at least one transaction, newest first. */
    async monthsWithData(limit = 24): Promise<string[]> {
      const rows = await db.all<{ month: string }>(
        `SELECT DISTINCT substr(date, 1, 7) AS month FROM transactions ORDER BY month DESC LIMIT ?`,
        [limit],
      );
      return rows.map((row) => row.month);
    },

    async latestDate(): Promise<IsoDate | null> {
      const row = await db.first<{ latest: string | null }>(
        'SELECT MAX(date) AS latest FROM transactions',
      );
      return row?.latest ?? null;
    },

    /** Recently categorized descriptions, newest first, for deterministic category suggestions. */
    async recentCategorized(limit = 2_000): Promise<{ description: string; categoryId: string }[]> {
      return db.all(
        `SELECT description, category_id AS categoryId FROM transactions
          WHERE category_id IS NOT NULL AND transfer_group_id IS NULL
          ORDER BY date DESC, created_at DESC LIMIT ?`,
        [limit],
      );
    },

    async count(): Promise<number> {
      const row = await db.first<{ count: number }>('SELECT COUNT(*) AS count FROM transactions');
      return row?.count ?? 0;
    },
  };
}

export type TransactionRepository = ReturnType<typeof createTransactionRepository>;
