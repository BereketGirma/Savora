import { beforeEach, describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from './errors';
import { createRepositories, type Repositories, type SavingsGoalInput } from './index';
import { LATEST_SCHEMA_VERSION, migrate } from './migrations';
import {
  createMigratedTestDb,
  createNodeSqliteDriver,
  createTestDeps,
} from './test-utils/node-sqlite-driver';

let repos: Repositories;

beforeEach(async () => {
  const { db, deps } = await createMigratedTestDb();
  repos = createRepositories(db, deps);
});

const emergency: SavingsGoalInput = {
  name: 'Emergency Fund',
  targetAmountMinor: 500_000,
  currentAmountMinor: 100_000,
  currency: 'USD',
  deadline: '2027-11-30',
  priority: 'high',
  monthlyContributionMinor: null,
  linkedAccountId: null,
};

describe('migration 2', () => {
  it('upgrades a version-1 database without touching existing data', async () => {
    const db = createNodeSqliteDriver();
    const deps = createTestDeps();
    await migrate(db, deps); // fresh install runs every migration
    expect((await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version).toBe(
      LATEST_SCHEMA_VERSION,
    );

    // Simulate an existing v1 install: drop the v2 table and rewind the version.
    await db.exec(
      "INSERT INTO accounts VALUES ('a', 'A', 'checking', 'USD', 0, '2026-11-30T00:00:00Z')",
    );
    // Drop everything added after v1 (newest first, respecting foreign keys).
    await db.exec(
      'DROP TABLE bank_account_links; DROP TABLE bank_connections; DROP TABLE recurring_payments; DROP TABLE scenario_adjustments; DROP TABLE savings_scenarios; DROP TABLE savings_goals; PRAGMA user_version = 1;',
    );
    await migrate(db, deps);
    expect(await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM accounts')).toEqual({ n: 1 });
    expect(await db.all('SELECT * FROM savings_goals')).toEqual([]);
  });
});

describe('savings goals', () => {
  it('creates, lists by priority and deadline, updates, and deletes', async () => {
    const low = await repos.savingsGoals.create({
      ...emergency,
      name: 'Vacation',
      priority: 'low',
      deadline: null,
    });
    const high = await repos.savingsGoals.create(emergency);
    const soon = await repos.savingsGoals.create({
      ...emergency,
      name: 'Laptop',
      deadline: '2027-01-31',
    });
    expect((await repos.savingsGoals.list()).map((g) => g.name)).toEqual([
      'Laptop',
      'Emergency Fund',
      'Vacation',
    ]);

    await repos.savingsGoals.update(high.id, { ...emergency, currentAmountMinor: 150_000 });
    expect((await repos.savingsGoals.get(high.id)).currentAmountMinor).toBe(150_000);

    await repos.savingsGoals.delete(low.id);
    await repos.savingsGoals.delete(soon.id);
    expect((await repos.savingsGoals.list()).map((g) => g.id)).toEqual([high.id]);
    await expect(repos.savingsGoals.get(low.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('validates amounts and dates', async () => {
    await expect(
      repos.savingsGoals.create({ ...emergency, targetAmountMinor: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repos.savingsGoals.create({ ...emergency, currentAmountMinor: -1 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      repos.savingsGoals.create({ ...emergency, deadline: '30/11/2027' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('links to an account in the same currency and unlinks when the account is deleted', async () => {
    const savings = await repos.accounts.create({
      name: 'Savings',
      type: 'savings',
      currency: 'USD',
      openingBalanceMinor: 0,
    });
    const euro = await repos.accounts.create({
      name: 'Euro',
      type: 'savings',
      currency: 'EUR',
      openingBalanceMinor: 0,
    });

    await expect(
      repos.savingsGoals.create({ ...emergency, linkedAccountId: euro.id }),
    ).rejects.toThrow('uses EUR');
    await expect(
      repos.savingsGoals.create({
        ...emergency,
        linkedAccountId: '00000000-0000-4000-8000-000000000000',
      }),
    ).rejects.toThrow('existing account');

    const goal = await repos.savingsGoals.create({ ...emergency, linkedAccountId: savings.id });
    await repos.accounts.delete(savings.id);
    expect((await repos.savingsGoals.get(goal.id)).linkedAccountId).toBeNull();
  });
});

describe('transactions.monthsWithData', () => {
  it('returns distinct months, newest first', async () => {
    const account = await repos.accounts.create({
      name: 'C',
      type: 'checking',
      currency: 'USD',
      openingBalanceMinor: 0,
    });
    for (const date of ['2026-09-03', '2026-11-01', '2026-09-20', '2026-10-15']) {
      await repos.transactions.create({
        accountId: account.id,
        categoryId: null,
        date,
        description: 'x',
        amountMinor: -1,
      });
    }
    expect(await repos.transactions.monthsWithData()).toEqual(['2026-11', '2026-10', '2026-09']);
  });
});
