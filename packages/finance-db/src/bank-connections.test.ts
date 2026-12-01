import type { BankAccount, BankTransaction } from '@savora/finance-models';
import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from './errors';
import { createRepositories, type Repositories } from './index';
import { createMigratedTestDb } from './test-utils/node-sqlite-driver';

let repos: Repositories;

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
});

const checking: BankAccount = {
  accountId: 'bank-chk',
  name: 'Everyday Checking',
  mask: '0000',
  type: 'depository',
  subtype: 'checking',
  currency: 'USD',
  currentBalanceMinor: 250_000,
};
const card: BankAccount = {
  ...checking,
  accountId: 'bank-card',
  name: 'Card',
  mask: null,
  type: 'credit',
  subtype: null,
  currentBalanceMinor: -40_000,
};

function bankTx(id: string, overrides: Partial<BankTransaction> = {}): BankTransaction {
  return {
    transactionId: id,
    accountId: 'bank-chk',
    date: '2026-11-10',
    description: 'Fresh Market',
    amountMinor: -8_420,
    currency: 'USD',
    pending: false,
    ...overrides,
  };
}

async function connected() {
  const connection = await repos.bankConnections.create({
    itemId: 'item-1',
    institutionName: 'Mock Bank',
  });
  const [localChecking] = await repos.bankConnections.linkAccounts(connection.id, [checking]);
  return { connection, localChecking: localChecking! };
}

describe('bank connections', () => {
  it('creates local accounts for chosen bank accounts only', async () => {
    const { connection } = await connected();
    const accounts = await repos.accounts.list();
    expect(accounts.map((a) => [a.name, a.type])).toEqual([
      ['Everyday Checking ••0000', 'checking'],
    ]);
    expect((await repos.bankConnections.get(connection.id)).accountIds).toEqual([accounts[0]!.id]);
    await expect(
      repos.bankConnections.create({ itemId: 'item-1', institutionName: null }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('applies a sync atomically: adds, updates, removes, and skips what it should', async () => {
    const { connection, localChecking } = await connected();
    const groceries = (await repos.categories.list()).find((c) => c.name === 'Groceries')!.id;
    await repos.transactions.create({
      accountId: localChecking,
      categoryId: null,
      date: '2026-11-12',
      description: 'POS NOODLE HOUSE #4',
      amountMinor: -2_350,
    });

    const first = await repos.bankConnections.applySync(
      connection.id,
      {
        added: [
          bankTx('t1'),
          bankTx('t2', { date: '2026-11-12', description: 'Noodle House', amountMinor: -2_350 }), // manual duplicate
          bankTx('t3', { pending: true }),
          bankTx('t4', { accountId: 'bank-card' }), // card was not included
        ],
        modified: [],
        removed: [],
        nextCursor: 'c1',
      },
      (description) => (description === 'Fresh Market' ? groceries : null),
    );
    expect(first).toEqual({
      added: 1,
      updated: 0,
      removed: 0,
      skippedDuplicates: 1,
      skippedPending: 1,
      skippedUnlinked: 1,
    });
    const [added] = (await repos.transactions.list()).filter((t) => t.source === 'bank_sync');
    expect(added).toMatchObject({ externalTransactionId: 't1', categoryId: groceries });
    expect((await repos.bankConnections.get(connection.id)).cursor).toBe('c1');

    const second = await repos.bankConnections.applySync(connection.id, {
      added: [bankTx('t1')], // replayed: becomes an update, not a duplicate
      modified: [bankTx('t1', { amountMinor: -9_000 })],
      removed: [{ transactionId: 'missing' }],
      nextCursor: 'c2',
    });
    expect(second).toMatchObject({ added: 0, updated: 2, removed: 0 });
    const synced = (await repos.transactions.list()).filter((t) => t.source === 'bank_sync');
    expect(synced.map((t) => t.amountMinor)).toEqual([-9_000]);

    const third = await repos.bankConnections.applySync(connection.id, {
      added: [],
      modified: [],
      removed: [{ transactionId: 't1' }],
      nextCursor: 'c3',
    });
    expect(third.removed).toBe(1);
    expect(await repos.bankConnections.syncedCount(connection.id)).toBe(0);
  });

  it('keeps the old cursor when a sync fails', async () => {
    const { connection } = await connected();
    await expect(
      repos.bankConnections.applySync(connection.id, {
        added: [bankTx('ok'), bankTx('bad', { date: 'not-a-date' })],
        modified: [],
        removed: [],
        nextCursor: 'should-not-be-saved',
      }),
    ).rejects.toThrow();
    expect((await repos.bankConnections.get(connection.id)).cursor).toBeNull();
    expect(await repos.bankConnections.syncedCount(connection.id)).toBe(0);
  });

  it('reconciles balances to the bank after syncing history', async () => {
    const { connection, localChecking } = await connected();
    await repos.bankConnections.applySync(connection.id, {
      added: [
        bankTx('a', { amountMinor: 300_000 }),
        bankTx('b', { amountMinor: -50_000, description: 'Rent' }),
      ],
      modified: [],
      removed: [],
      nextCursor: 'c',
    });
    await repos.bankConnections.reconcileBalances(connection.id, [checking]);
    const account = (await repos.accounts.list()).find((a) => a.id === localChecking)!;
    expect(account.balanceMinor).toBe(250_000);
  });

  it('removes the connection and, only if asked, its data', async () => {
    const keep = await connected();
    await repos.bankConnections.remove(keep.connection.id, { deleteData: false });
    expect(await repos.accounts.list()).toHaveLength(1);

    const other = await repos.bankConnections.create({ itemId: 'item-2', institutionName: null });
    await repos.bankConnections.linkAccounts(other.id, [card]);
    await repos.bankConnections.remove(other.id, { deleteData: true });
    expect((await repos.accounts.list()).map((a) => a.name)).toEqual(['Everyday Checking ••0000']);
  });

  it('records errors and disconnection', async () => {
    const { connection } = await connected();
    await repos.bankConnections.markError(connection.id, 'Bank login expired');
    expect(await repos.bankConnections.get(connection.id)).toMatchObject({
      status: 'error',
      lastError: 'Bank login expired',
    });
    await repos.bankConnections.markDisconnected(connection.id);
    expect((await repos.bankConnections.get(connection.id)).status).toBe('disconnected');
  });
});
