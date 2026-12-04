import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_APPLICATION_ID,
  BackupError,
  checkBackupPassphrase,
  exportBackup,
  stageRestore,
} from './backup';
import type { SqlDriver } from './driver';
import { createRepositories } from './index';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, migrate } from './migrations';
import {
  createMigratedTestDb,
  createNodeSqliteDriver,
  createTestDeps,
} from './test-utils/node-sqlite-driver';

// Encryption itself is not exercised here: node:sqlite ignores KEY and the test driver emulates
// sqlcipher_export. scripts/sqlcipher-backup-check runs the same SQL against real SQLCipher.

const PASSPHRASE = 'fictional test passphrase';
const STAGING_KEY = `x'${'ab'.repeat(32)}'`;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'savora-backup-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function seededDb() {
  const { db, deps } = await createMigratedTestDb();
  const repos = createRepositories(db, deps);
  const account = await repos.accounts.create({
    name: 'Fictional Checking',
    type: 'checking',
    currency: 'USD',
    openingBalanceMinor: 100_000,
  });
  await repos.transactions.create({
    accountId: account.id,
    categoryId: null,
    date: '2026-11-02',
    description: 'Fictional coffee',
    amountMinor: -450,
  });
  await repos.savingsGoals.create({
    name: 'Fictional trip',
    targetAmountMinor: 200_000,
    currentAmountMinor: 10_000,
    currency: 'USD',
    priority: 'high',
    deadline: '2027-06-01',
    monthlyContributionMinor: null,
    linkedAccountId: null,
  });
  return { db, repos };
}

async function attachedNames(db: SqlDriver): Promise<string[]> {
  return (await db.all<{ name: string }>('PRAGMA database_list')).map((row) => row.name);
}

function restoreInto(db: SqlDriver, backupPath: string, passphrase = PASSPHRASE) {
  return stageRestore(db, {
    backupPath,
    passphrase,
    stagingPath: join(dir, 'staging.db'),
    stagingKey: STAGING_KEY,
  });
}

describe('checkBackupPassphrase', () => {
  it('requires a non-blank passphrase of at least 12 characters', () => {
    expect(checkBackupPassphrase('')).toMatch(/Enter/);
    expect(checkBackupPassphrase('             ')).toMatch(/Enter/);
    expect(checkBackupPassphrase('short pass')).toMatch(/at least 12/);
    expect(checkBackupPassphrase('twelve chars')).toBeNull();
    expect(checkBackupPassphrase('x'.repeat(1025))).toMatch(/too long/);
  });

  it('counts characters, not UTF-16 units', () => {
    expect(checkBackupPassphrase('🔒'.repeat(11))).toMatch(/at least 12/);
    expect(checkBackupPassphrase('🔒'.repeat(12))).toBeNull();
  });
});

describe('exportBackup and stageRestore', () => {
  it('round-trips every record into a staging database that opens and migrates', async () => {
    const { db, repos } = await seededDb();
    const backupPath = join(dir, 'backup.savora');

    const exported = await exportBackup(db, { filePath: backupPath, passphrase: PASSPHRASE });
    expect(exported).toEqual({
      schemaVersion: LATEST_SCHEMA_VERSION,
      accountCount: 1,
      transactionCount: 1,
    });
    expect(await attachedNames(db)).toEqual(['main']);

    // Restore on a "new device" whose database has different data.
    const other = await createMigratedTestDb();
    const info = await restoreInto(other.db, backupPath);
    expect(info).toEqual(exported);
    expect(await attachedNames(other.db)).toEqual(['main']);

    const staged = createNodeSqliteDriver(join(dir, 'staging.db'));
    await migrate(staged, createTestDeps());
    const restored = createRepositories(staged, createTestDeps());
    expect(await restored.accounts.list()).toEqual(await repos.accounts.list());
    expect(await restored.transactions.list()).toEqual(await repos.transactions.list());
    expect(await restored.savingsGoals.list()).toEqual(await repos.savingsGoals.list());
    expect(await restored.categories.list()).toEqual(await repos.categories.list());
    const indexes = await staged.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'transactions_date'",
    );
    expect(indexes).toHaveLength(1);
    staged.close();
  });

  it('marks the backup with the Savora application id and schema version', async () => {
    const { db } = await seededDb();
    const backupPath = join(dir, 'backup.savora');
    await exportBackup(db, { filePath: backupPath, passphrase: PASSPHRASE });
    const file = new DatabaseSync(backupPath, { readOnly: true });
    expect(file.prepare('PRAGMA application_id').get()).toEqual({
      application_id: BACKUP_APPLICATION_ID,
    });
    expect(file.prepare('PRAGMA user_version').get()).toEqual({
      user_version: LATEST_SCHEMA_VERSION,
    });
    file.close();
  });

  it('refuses a weak passphrase before touching the file system', async () => {
    const { db } = await seededDb();
    await expect(
      exportBackup(db, { filePath: join(dir, 'b.savora'), passphrase: 'short' }),
    ).rejects.toMatchObject({ code: 'invalid_passphrase' });
    expect(await attachedNames(db)).toEqual(['main']);
  });

  it('refuses to overwrite a non-empty destination', async () => {
    const { db } = await seededDb();
    const backupPath = join(dir, 'backup.savora');
    await exportBackup(db, { filePath: backupPath, passphrase: PASSPHRASE });
    await expect(
      exportBackup(db, { filePath: backupPath, passphrase: PASSPHRASE }),
    ).rejects.toMatchObject({ code: 'failed' });
    expect(await attachedNames(db)).toEqual(['main']);
  });

  it('restores a backup from an older schema version and migrates it forward', async () => {
    const old = createNodeSqliteDriver(join(dir, 'old.db'));
    const deps = createTestDeps();
    for (const migration of MIGRATIONS.filter((m) => m.version <= 3)) {
      await old.transaction(async (tx) => {
        await migration.up(tx, deps);
        await tx.exec(`PRAGMA user_version = ${migration.version}`);
      });
    }
    const backupPath = join(dir, 'old-backup.savora');
    expect(
      (await exportBackup(old, { filePath: backupPath, passphrase: PASSPHRASE })).schemaVersion,
    ).toBe(3);
    old.close();

    const { db } = await createMigratedTestDb();
    expect((await restoreInto(db, backupPath)).schemaVersion).toBe(3);
    const staged = createNodeSqliteDriver(join(dir, 'staging.db'));
    expect(await migrate(staged, createTestDeps())).toBe(LATEST_SCHEMA_VERSION);
    expect(await createRepositories(staged, createTestDeps()).bankConnections.list()).toEqual([]);
    staged.close();
  });
});

describe('stageRestore rejections', () => {
  async function expectRejected(backupPath: string, code: BackupError['code']) {
    const { db } = await seededDb();
    const error = await restoreInto(db, backupPath).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackupError);
    expect(error).toMatchObject({ code });
    // Nothing stays attached and the live database is untouched.
    expect(await attachedNames(db)).toEqual(['main']);
    expect((await db.first<{ n: number }>('SELECT count(*) AS n FROM accounts'))?.n).toBe(1);
  }

  function sqliteFile(name: string, setup: string): string {
    const path = join(dir, name);
    const file = new DatabaseSync(path);
    file.exec(setup);
    file.close();
    return path;
  }

  it('reports an unreadable file as a wrong passphrase', async () => {
    const path = join(dir, 'garbage.savora');
    writeFileSync(path, Buffer.alloc(8192, 7));
    await expectRejected(path, 'wrong_passphrase');
  });

  it('rejects an SQLite file that is not a Savora backup', async () => {
    const path = sqliteFile('other.db', 'CREATE TABLE accounts (id TEXT); PRAGMA user_version = 1');
    await expectRejected(path, 'not_a_backup');
  });

  it('rejects a backup from a newer app version', async () => {
    const path = sqliteFile(
      'newer.savora',
      `CREATE TABLE accounts (id TEXT); CREATE TABLE categories (id TEXT);
       CREATE TABLE transactions (id TEXT);
       PRAGMA application_id = ${BACKUP_APPLICATION_ID};
       PRAGMA user_version = ${LATEST_SCHEMA_VERSION + 1};`,
    );
    await expectRejected(path, 'newer_version');
  });

  it('rejects a backup with no schema version', async () => {
    const path = sqliteFile(
      'unversioned.savora',
      `CREATE TABLE accounts (id TEXT); PRAGMA application_id = ${BACKUP_APPLICATION_ID};`,
    );
    await expectRejected(path, 'not_a_backup');
  });

  it('rejects a backup missing core tables', async () => {
    const path = sqliteFile(
      'partial.savora',
      `CREATE TABLE accounts (id TEXT);
       PRAGMA application_id = ${BACKUP_APPLICATION_ID}; PRAGMA user_version = 1;`,
    );
    await expectRejected(path, 'corrupt');
  });

  it('requires a passphrase', async () => {
    const { db } = await seededDb();
    await expect(restoreInto(db, join(dir, 'x.savora'), '')).rejects.toMatchObject({
      code: 'invalid_passphrase',
    });
  });

  it('refuses to stage into a non-empty file', async () => {
    const { db } = await seededDb();
    const backupPath = join(dir, 'backup.savora');
    await exportBackup(db, { filePath: backupPath, passphrase: PASSPHRASE });
    sqliteFile('staging.db', 'CREATE TABLE leftover (id TEXT)');
    await expect(restoreInto(db, backupPath)).rejects.toMatchObject({ code: 'failed' });
    expect(await attachedNames(db)).toEqual(['main']);
  });
});
