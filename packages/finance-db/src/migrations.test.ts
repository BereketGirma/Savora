import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from './default-categories';
import { LATEST_SCHEMA_VERSION, migrate } from './migrations';
import { createNodeSqliteDriver, createTestDeps } from './test-utils/node-sqlite-driver';

describe('migrate', () => {
  const db = createNodeSqliteDriver();
  afterEach(() => undefined);

  it('creates the schema, seeds default categories, and records the version', async () => {
    expect(await migrate(db, createTestDeps())).toBe(LATEST_SCHEMA_VERSION);
    const version = await db.first<{ user_version: number }>('PRAGMA user_version');
    expect(version?.user_version).toBe(LATEST_SCHEMA_VERSION);
    const count = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
    expect(count?.n).toBe(DEFAULT_CATEGORIES.length);
  });

  it('is idempotent', async () => {
    await migrate(db, createTestDeps());
    const count = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
    expect(count?.n).toBe(DEFAULT_CATEGORIES.length);
  });

  it('refuses a database from a newer app version', async () => {
    const newer = createNodeSqliteDriver();
    await newer.exec(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION + 1}`);
    await expect(migrate(newer, createTestDeps())).rejects.toThrow(/newer than this app supports/);
  });

  it('enforces integer money and non-zero amounts at the database level', async () => {
    await db.exec(
      "INSERT INTO accounts VALUES ('a', 'A', 'checking', 'USD', 0, '2026-11-30T00:00:00Z')",
    );
    const insert = (amount: string) =>
      db.exec(
        `INSERT INTO transactions (id, account_id, date, description, amount_minor, currency, source, created_at)
         VALUES ('t${Math.random()}', 'a', '2026-11-01', 'x', ${amount}, 'USD', 'manual', '2026-11-30T00:00:00Z')`,
      );
    await expect(insert('0')).rejects.toThrow(/CHECK constraint/);
    await expect(insert('12.5')).rejects.toThrow(/cannot store REAL value in INTEGER column/);
    await expect(insert('-1250')).resolves.toBeUndefined();
  });
});
