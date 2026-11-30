import { accountBalanceMinor } from '@savora/finance-core';
import { beforeEach, describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from './errors';
import { createRepositories, type Repositories, type SqlDriver } from './index';
import { createMigratedTestDb } from './test-utils/node-sqlite-driver';

let repos: Repositories;
let rawDb: SqlDriver;
let tick: () => void;

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
  rawDb = db;
  tick = deps.tick;
});

async function checking(openingBalanceMinor = 100_000) {
  return repos.accounts.create({
    name: 'Checking',
    type: 'checking',
    currency: 'USD',
    openingBalanceMinor,
  });
}

describe('accounts', () => {
  it('creates, lists with exact balances, updates, and deletes', async () => {
    const account = await checking();
    await repos.transactions.create({
      accountId: account.id,
      categoryId: null,
      date: '2026-11-02',
      description: 'Coffee',
      amountMinor: -450,
    });
    const [listed] = await repos.accounts.list();
    expect(listed).toMatchObject({ name: 'Checking', balanceMinor: 99_550, transactionCount: 1 });

    // SQL aggregation must agree with the finance-core implementation.
    const transactions = await repos.transactions.list();
    expect(listed?.balanceMinor).toBe(accountBalanceMinor(account, transactions));

    await repos.accounts.update(account.id, {
      name: 'Main',
      type: 'checking',
      openingBalanceMinor: 0,
    });
    expect((await repos.accounts.get(account.id)).name).toBe('Main');

    await repos.accounts.delete(account.id);
    expect(await repos.accounts.list()).toEqual([]);
    expect(await repos.transactions.count()).toBe(0);
  });

  it('validates input', async () => {
    await expect(
      repos.accounts.create({
        name: ' ',
        type: 'checking',
        currency: 'USD',
        openingBalanceMinor: 0,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repos.accounts.create({
        name: 'X',
        type: 'checking',
        currency: 'usd',
        openingBalanceMinor: 0,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repos.accounts.create({
        name: 'X',
        type: 'checking',
        currency: 'USD',
        openingBalanceMinor: 1.5,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws NotFoundError for unknown ids', async () => {
    await expect(repos.accounts.get('missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('categories', () => {
  it('lists seeded defaults, rejects duplicate names, and uncategorizes on delete', async () => {
    const categories = await repos.categories.list();
    expect(categories.map((c) => c.name)).toContain('Groceries');

    await expect(
      repos.categories.create({
        name: 'groceries',
        type: 'expense',
        isEssential: true,
        minimumSpendMinor: null,
        disruptionWeight: 5,
      }),
    ).rejects.toThrow('"groceries" already exists');

    const pets = await repos.categories.create({
      name: 'Pets',
      type: 'expense',
      isEssential: false,
      minimumSpendMinor: null,
      disruptionWeight: 6,
    });
    const account = await checking();
    const transaction = await repos.transactions.create({
      accountId: account.id,
      categoryId: pets.id,
      date: '2026-11-03',
      description: 'Pet food',
      amountMinor: -2_000,
    });
    await repos.categories.delete(pets.id);
    expect((await repos.transactions.get(transaction.id)).categoryId).toBeNull();
  });
});

describe('transactions', () => {
  it('uses the account currency and rejects unknown accounts', async () => {
    const account = await repos.accounts.create({
      name: 'Euro',
      type: 'checking',
      currency: 'EUR',
      openingBalanceMinor: 0,
    });
    const created = await repos.transactions.create({
      accountId: account.id,
      categoryId: null,
      date: '2026-11-01',
      description: 'Bakery',
      amountMinor: -350,
    });
    expect(created.currency).toBe('EUR');
    await expect(
      repos.transactions.create({
        accountId: 'nope',
        categoryId: null,
        date: '2026-11-01',
        description: 'X',
        amountMinor: -1,
      }),
    ).rejects.toThrow('Choose an existing account');
  });

  it('validates amounts and dates', async () => {
    const account = await checking();
    const base = { accountId: account.id, categoryId: null, description: 'X' };
    await expect(
      repos.transactions.create({ ...base, date: '2026-11-01', amountMinor: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repos.transactions.create({ ...base, date: '11/01/2026', amountMinor: -1 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('searches case-insensitively and treats wildcards literally', async () => {
    const account = await checking();
    for (const description of ['Fresh Market', 'FRESH juice', '100% Pure', 'Other']) {
      await repos.transactions.create({
        accountId: account.id,
        categoryId: null,
        date: '2026-11-01',
        description,
        amountMinor: -100,
      });
    }
    expect((await repos.transactions.list({ search: 'fresh' })).length).toBe(2);
    expect((await repos.transactions.list({ search: '%' })).map((t) => t.description)).toEqual([
      '100% Pure',
    ]);
  });

  it('orders newest first and paginates', async () => {
    const account = await checking();
    for (const date of ['2026-11-01', '2026-11-03', '2026-11-02']) {
      await repos.transactions.create({
        accountId: account.id,
        categoryId: null,
        date,
        description: date,
        amountMinor: -1,
      });
      tick();
    }
    const page = await repos.transactions.list({ limit: 2 });
    expect(page.map((t) => t.date)).toEqual(['2026-11-03', '2026-11-02']);
    expect((await repos.transactions.list({ limit: 2, offset: 2 })).map((t) => t.date)).toEqual([
      '2026-11-01',
    ]);
  });

  it('bulk re-categorizes', async () => {
    const account = await checking();
    const [groceries] = (await repos.categories.list()).filter((c) => c.name === 'Groceries');
    const a = await repos.transactions.create({
      accountId: account.id,
      categoryId: null,
      date: '2026-11-01',
      description: 'A',
      amountMinor: -1,
    });
    const b = await repos.transactions.create({
      accountId: account.id,
      categoryId: null,
      date: '2026-11-01',
      description: 'B',
      amountMinor: -1,
    });
    expect(await repos.transactions.setCategory([a.id, b.id], groceries!.id)).toBe(2);
    expect((await repos.transactions.list()).every((t) => t.categoryName === 'Groceries')).toBe(
      true,
    );
  });
});

describe('transfers', () => {
  it('creates two linked legs that net to zero across accounts', async () => {
    const from = await checking(100_000);
    const to = await repos.accounts.create({
      name: 'Savings',
      type: 'savings',
      currency: 'USD',
      openingBalanceMinor: 0,
    });
    const [out, into] = await repos.transactions.createTransfer({
      fromAccountId: from.id,
      toAccountId: to.id,
      amountMinor: 25_000,
      date: '2026-11-15',
      description: 'Save',
    });
    expect(out.amountMinor).toBe(-25_000);
    expect(into.amountMinor).toBe(25_000);
    expect(out.transferGroupId).toBe(into.transferGroupId);
    expect(out.categoryId).not.toBeNull();

    const balances = Object.fromEntries(
      (await repos.accounts.list()).map((a) => [a.name, a.balanceMinor]),
    );
    expect(balances).toEqual({ Checking: 75_000, Savings: 25_000 });
  });

  it('deletes both legs together and blocks editing', async () => {
    const from = await checking();
    const to = await repos.accounts.create({
      name: 'Savings',
      type: 'savings',
      currency: 'USD',
      openingBalanceMinor: 0,
    });
    const [out] = await repos.transactions.createTransfer({
      fromAccountId: from.id,
      toAccountId: to.id,
      amountMinor: 100,
      date: '2026-11-15',
      description: 'Save',
    });
    await expect(
      repos.transactions.update(out.id, {
        accountId: from.id,
        categoryId: null,
        date: '2026-11-15',
        description: 'x',
        amountMinor: -5,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await repos.transactions.delete(out.id);
    expect(await repos.transactions.count()).toBe(0);
  });

  it('unlinks the surviving leg when one account is deleted', async () => {
    const from = await checking();
    const to = await repos.accounts.create({
      name: 'Savings',
      type: 'savings',
      currency: 'USD',
      openingBalanceMinor: 0,
    });
    await repos.transactions.createTransfer({
      fromAccountId: from.id,
      toAccountId: to.id,
      amountMinor: 100,
      date: '2026-11-15',
      description: 'Save',
    });
    await repos.accounts.delete(from.id);
    const [remaining] = await repos.transactions.list();
    expect(remaining?.transferGroupId).toBeNull();
  });

  it('rejects same-account, non-positive, and cross-currency transfers', async () => {
    const usd = await checking();
    const eur = await repos.accounts.create({
      name: 'EUR',
      type: 'checking',
      currency: 'EUR',
      openingBalanceMinor: 0,
    });
    const base = { amountMinor: 100, date: '2026-11-15', description: 'x' };
    await expect(
      repos.transactions.createTransfer({ ...base, fromAccountId: usd.id, toAccountId: usd.id }),
    ).rejects.toThrow('two different accounts');
    await expect(
      repos.transactions.createTransfer({
        ...base,
        amountMinor: -1,
        fromAccountId: usd.id,
        toAccountId: eur.id,
      }),
    ).rejects.toThrow('greater than zero');
    await expect(
      repos.transactions.createTransfer({ ...base, fromAccountId: usd.id, toAccountId: eur.id }),
    ).rejects.toThrow('different currencies');
    expect(await repos.transactions.count()).toBe(0);
  });
});

describe('imports', () => {
  it('inserts drafts atomically and rolls back everything on a bad row', async () => {
    const account = await checking();
    const good = {
      date: '2026-11-01',
      description: 'A',
      amountMinor: -100,
      externalTransactionId: 'X1',
      categoryId: null,
    };
    expect(
      await repos.transactions.importDrafts(account.id, [
        good,
        { ...good, externalTransactionId: 'X2' },
      ]),
    ).toBe(2);
    await expect(
      repos.transactions.importDrafts(account.id, [good, { ...good, amountMinor: 0 }]),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await repos.transactions.count()).toBe(2);
    const [first] = await repos.transactions.list();
    expect(first?.source).toBe('csv_import');
  });

  it('remembers mappings by header signature and ignores corrupted ones', async () => {
    const mapping = {
      hasHeaderRow: true,
      dateColumn: 0,
      dateFormat: 'YMD' as const,
      descriptionColumn: 1,
      amount: { kind: 'signed' as const, column: 2, invert: false },
      decimalSeparator: '.' as const,
      externalIdColumn: null,
    };
    await repos.importMappings.save('My bank', 'date|description|amount', mapping);
    await repos.importMappings.save('My bank v2', 'date|description|amount', {
      ...mapping,
      amount: { kind: 'signed', column: 2, invert: true },
    });
    const saved = await repos.importMappings.findBySignature('date|description|amount');
    expect(saved).toMatchObject({ name: 'My bank v2', mapping: { amount: { invert: true } } });
    expect(await repos.importMappings.findBySignature('unknown')).toBeNull();

    await rawDb.exec(
      `INSERT INTO import_mappings VALUES ('bad', 'Bad', 'sig', '{"dateColumn": -1}', 'x', 'x')`,
    );
    expect(await repos.importMappings.findBySignature('sig')).toBeNull();
  });
});
