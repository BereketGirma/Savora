import { merchantKey } from '@savora/finance-core';
import {
  type AccountType,
  type BankAccount,
  type BankTransaction,
  TransactionSchema,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { NotFoundError, parseOrThrow, ValidationError } from '../errors';

export type BankConnectionStatus = 'active' | 'error' | 'disconnected';

export interface BankConnection {
  id: string;
  itemId: string;
  institutionName: string | null;
  status: BankConnectionStatus;
  cursor: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
  /** Local accounts fed by this connection. */
  accountIds: string[];
}

interface ConnectionRow {
  id: string;
  item_id: string;
  institution_name: string | null;
  status: BankConnectionStatus;
  cursor: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface SyncBatch {
  added: readonly BankTransaction[];
  modified: readonly BankTransaction[];
  removed: readonly { transactionId: string }[];
  nextCursor: string;
}

export interface SyncResult {
  added: number;
  updated: number;
  removed: number;
  /** Skipped because a matching manual or CSV-imported transaction already exists. */
  skippedDuplicates: number;
  /** Pending transactions are skipped until they post, to avoid double counting. */
  skippedPending: number;
  /** Transactions for bank accounts the user chose not to include. */
  skippedUnlinked: number;
}

const ACCOUNT_TYPE: Record<BankAccount['type'], AccountType> = {
  depository: 'checking',
  credit: 'credit_card',
  loan: 'loan',
  investment: 'investment',
  other: 'other',
};

function localAccountType(account: BankAccount): AccountType {
  if (account.type === 'depository' && account.subtype === 'savings') return 'savings';
  return ACCOUNT_TYPE[account.type];
}

function toConnection(row: ConnectionRow, accountIds: string[]): BankConnection {
  return {
    id: row.id,
    itemId: row.item_id,
    institutionName: row.institution_name,
    status: row.status,
    cursor: row.cursor,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    createdAt: row.created_at,
    accountIds,
  };
}

/** Bank connections and the application of synced transactions. Tokens are never stored here. */
export function createBankConnectionRepository(db: SqlDriver, deps: DbDeps) {
  async function links(tx: SqlDriver, connectionId: string): Promise<Map<string, string>> {
    const rows = await tx.all<{ bank_account_id: string; account_id: string }>(
      'SELECT bank_account_id, account_id FROM bank_account_links WHERE connection_id = ?',
      [connectionId],
    );
    return new Map(rows.map((r) => [r.bank_account_id, r.account_id]));
  }

  async function getConnection(tx: SqlDriver, id: string): Promise<BankConnection> {
    const row = await tx.first<ConnectionRow>('SELECT * FROM bank_connections WHERE id = ?', [id]);
    if (!row) throw new NotFoundError('Bank connection');
    return toConnection(row, [...(await links(tx, id)).values()]);
  }

  return {
    async list(): Promise<BankConnection[]> {
      const rows = await db.all<ConnectionRow>(
        'SELECT * FROM bank_connections ORDER BY created_at',
      );
      return Promise.all(
        rows.map(async (row) => toConnection(row, [...(await links(db, row.id)).values()])),
      );
    },

    get: (id: string) => getConnection(db, id),

    async create(input: {
      itemId: string;
      institutionName: string | null;
    }): Promise<BankConnection> {
      const id = deps.generateId();
      try {
        await db.run(
          `INSERT INTO bank_connections (id, item_id, institution_name, status, created_at)
           VALUES (?, ?, ?, 'active', ?)`,
          [id, input.itemId, input.institutionName, deps.now()],
        );
      } catch (error) {
        if (error instanceof Error && /UNIQUE/i.test(error.message)) {
          throw new ValidationError('This bank is already connected');
        }
        throw error;
      }
      return getConnection(db, id);
    },

    /**
     * Creates a local account for each bank account the user chose to include and links them.
     * Balances are reconciled after the first sync (see `reconcileBalances`).
     */
    async linkAccounts(connectionId: string, accounts: readonly BankAccount[]): Promise<string[]> {
      return db.transaction(async (tx) => {
        await getConnection(tx, connectionId);
        const ids: string[] = [];
        for (const account of accounts) {
          const id = deps.generateId();
          const name = `${account.name}${account.mask ? ` ••${account.mask}` : ''}`.slice(0, 100);
          await tx.run(
            `INSERT INTO accounts (id, name, type, currency, opening_balance_minor, created_at)
             VALUES (?, ?, ?, ?, 0, ?)`,
            [id, name, localAccountType(account), account.currency, deps.now()],
          );
          await tx.run(
            'INSERT INTO bank_account_links (connection_id, bank_account_id, account_id) VALUES (?, ?, ?)',
            [connectionId, account.accountId, id],
          );
          ids.push(id);
        }
        return ids;
      });
    },

    /**
     * Sets each linked account's opening balance so that its Savora balance equals the bank's
     * current balance, given the transactions synced so far.
     */
    async reconcileBalances(connectionId: string, accounts: readonly BankAccount[]): Promise<void> {
      await db.transaction(async (tx) => {
        const linked = await links(tx, connectionId);
        for (const account of accounts) {
          const localId = linked.get(account.accountId);
          if (!localId || account.currentBalanceMinor === null) continue;
          const row = await tx.first<{ total: number }>(
            'SELECT COALESCE(SUM(amount_minor), 0) AS total FROM transactions WHERE account_id = ?',
            [localId],
          );
          await tx.run('UPDATE accounts SET opening_balance_minor = ? WHERE id = ?', [
            account.currentBalanceMinor - (row?.total ?? 0),
            localId,
          ]);
        }
      });
    },

    /**
     * Applies one complete sync (all pages) atomically, then stores the new cursor. If anything
     * fails, nothing changes and the old cursor remains, so the next sync restarts cleanly, as
     * Plaid recommends.
     */
    async applySync(
      connectionId: string,
      batch: SyncBatch,
      suggestCategory: (description: string) => string | null = () => null,
    ): Promise<SyncResult> {
      return db.transaction(async (tx) => {
        const linked = await links(tx, connectionId);
        const result: SyncResult = {
          added: 0,
          updated: 0,
          removed: 0,
          skippedDuplicates: 0,
          skippedPending: 0,
          skippedUnlinked: 0,
        };
        const createdAt = deps.now();

        const findByExternalId = (accountId: string, externalId: string) =>
          tx.first<{ id: string }>(
            'SELECT id FROM transactions WHERE account_id = ? AND external_transaction_id = ?',
            [accountId, externalId],
          );

        const upsert = async (t: BankTransaction, allowInsert: boolean) => {
          const accountId = linked.get(t.accountId);
          if (!accountId) {
            result.skippedUnlinked += 1;
            return;
          }
          if (t.pending) {
            result.skippedPending += 1;
            return;
          }
          const existing = await findByExternalId(accountId, t.transactionId);
          if (existing) {
            await tx.run(
              'UPDATE transactions SET date = ?, description = ?, amount_minor = ?, currency = ? WHERE id = ?',
              [t.date, t.description, t.amountMinor, t.currency, existing.id],
            );
            result.updated += 1;
            return;
          }
          if (!allowInsert) return;

          // Skip if the same purchase was already entered by hand or imported from CSV.
          const sameDay = await tx.all<{ description: string }>(
            `SELECT description FROM transactions
              WHERE account_id = ? AND date = ? AND amount_minor = ? AND source <> 'bank_sync'`,
            [accountId, t.date, t.amountMinor],
          );
          const key = merchantKey(t.description);
          if (sameDay.some((row) => merchantKey(row.description) === key)) {
            result.skippedDuplicates += 1;
            return;
          }

          const transaction = parseOrThrow(() =>
            TransactionSchema.parse({
              id: deps.generateId(),
              accountId,
              categoryId: suggestCategory(t.description),
              date: t.date,
              description: t.description,
              amountMinor: t.amountMinor,
              currency: t.currency,
              merchant: null,
              source: 'bank_sync',
              externalTransactionId: t.transactionId,
              transferGroupId: null,
              createdAt,
            }),
          );
          await tx.run(
            `INSERT INTO transactions (id, account_id, category_id, date, description, amount_minor, currency,
               merchant, source, external_transaction_id, transfer_group_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              transaction.id,
              transaction.accountId,
              transaction.categoryId,
              transaction.date,
              transaction.description,
              transaction.amountMinor,
              transaction.currency,
              null,
              'bank_sync',
              transaction.externalTransactionId,
              null,
              transaction.createdAt,
            ],
          );
          result.added += 1;
        };

        for (const t of batch.added) await upsert(t, true);
        // A modification can be the first time we see a posted version of a pending transaction.
        for (const t of batch.modified) await upsert(t, true);
        for (const { transactionId } of batch.removed) {
          const accountIds = [...linked.values()];
          if (accountIds.length === 0) continue;
          const deleted = await tx.run(
            `DELETE FROM transactions WHERE source = 'bank_sync' AND external_transaction_id = ?
               AND account_id IN (${accountIds.map(() => '?').join(', ')})`,
            [transactionId, ...accountIds],
          );
          result.removed += deleted.changes;
        }

        await tx.run(
          `UPDATE bank_connections SET cursor = ?, last_synced_at = ?, status = 'active', last_error = NULL WHERE id = ?`,
          [batch.nextCursor, createdAt, connectionId],
        );
        return result;
      });
    },

    /** Records a sync failure. The message must be user-safe (no tokens or amounts). */
    async markError(connectionId: string, message: string): Promise<void> {
      await db.run(`UPDATE bank_connections SET status = 'error', last_error = ? WHERE id = ?`, [
        message.slice(0, 300),
        connectionId,
      ]);
    },

    async markDisconnected(connectionId: string): Promise<void> {
      await db.run(
        `UPDATE bank_connections SET status = 'disconnected', cursor = NULL WHERE id = ?`,
        [connectionId],
      );
    },

    /**
     * Removes the connection record. Synced transactions and their accounts stay unless
     * `deleteData` is true, in which case the linked accounts (and their transactions) go too.
     */
    async remove(connectionId: string, { deleteData }: { deleteData: boolean }): Promise<void> {
      await db.transaction(async (tx) => {
        const linked = [...(await links(tx, connectionId)).values()];
        if (deleteData) {
          for (const accountId of linked)
            await tx.run('DELETE FROM accounts WHERE id = ?', [accountId]);
        }
        const result = await tx.run('DELETE FROM bank_connections WHERE id = ?', [connectionId]);
        if (result.changes === 0) throw new NotFoundError('Bank connection');
      });
    },

    /** Number of transactions synced from this connection's accounts, for display. */
    async syncedCount(connectionId: string): Promise<number> {
      const row = await db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM transactions WHERE source = 'bank_sync'
           AND account_id IN (SELECT account_id FROM bank_account_links WHERE connection_id = ?)`,
        [connectionId],
      );
      return row?.n ?? 0;
    },
  };
}

export type BankConnectionRepository = ReturnType<typeof createBankConnectionRepository>;
