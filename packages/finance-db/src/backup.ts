import type { SqlDriver } from './driver';
import { LATEST_SCHEMA_VERSION } from './migrations';

/**
 * Encrypted backups (ADR 0010).
 *
 * A backup is a complete copy of the database written by SQLCipher's `sqlcipher_export` into a
 * new file keyed with a user passphrase. SQLCipher derives the file key from the passphrase
 * (PBKDF2-HMAC-SHA512 with a random per-file salt) and authenticates every page. No
 * cryptography is implemented here. Restoring re-exports the backup into a staging file keyed
 * with the device key; the caller then swaps that file in place of the live database.
 *
 * Passphrases and keys are passed only as bound parameters, never spliced into SQL. The SQL in
 * this file is checked against the SQLCipher build the app ships by
 * `scripts/sqlcipher-backup-check` (keep the two in sync).
 */

/** "SAVR": SQLite `application_id` marking a file as a Savora backup. */
export const BACKUP_APPLICATION_ID = 0x53415652;
export const BACKUP_PASSPHRASE_MIN_LENGTH = 12;
export const BACKUP_PASSPHRASE_MAX_LENGTH = 1024;

const BACKUP_ALIAS = 'savora_backup';
const RESTORE_ALIAS = 'savora_restore';
const STAGING_ALIAS = 'savora_staging';
/** Present in every schema version, so a file without them is not a usable backup. */
const REQUIRED_TABLES = ['accounts', 'categories', 'transactions'] as const;

export type BackupErrorCode =
  | 'invalid_passphrase'
  /** Wrong passphrase, or not an encrypted SQLite file at all (SQLCipher cannot tell). */
  | 'wrong_passphrase'
  | 'not_a_backup'
  | 'newer_version'
  | 'corrupt'
  | 'failed';

/** A backup or restore problem. The message is safe to show and contains no stored data. */
export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    message: string,
    /** Underlying error, for development builds only. */
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface BackupInfo {
  schemaVersion: number;
  accountCount: number;
  transactionCount: number;
}

/** Returns a user-facing problem with the passphrase, or `null` if it is acceptable. */
export function checkBackupPassphrase(passphrase: string): string | null {
  const length = [...passphrase].length;
  if (passphrase.trim().length === 0) return 'Enter a passphrase.';
  if (length < BACKUP_PASSPHRASE_MIN_LENGTH) {
    return `Use at least ${BACKUP_PASSPHRASE_MIN_LENGTH} characters. A few unrelated words work well.`;
  }
  if (length > BACKUP_PASSPHRASE_MAX_LENGTH) return 'This passphrase is too long.';
  return null;
}

/**
 * Writes an encrypted copy of the open database to `filePath`, which must not exist yet (or be
 * empty). Must not be called inside a transaction (SQLite forbids ATTACH there).
 */
export async function exportBackup(
  db: SqlDriver,
  options: { filePath: string; passphrase: string },
): Promise<BackupInfo> {
  const problem = checkBackupPassphrase(options.passphrase);
  if (problem) throw new BackupError('invalid_passphrase', problem);

  const schemaVersion = await userVersion(db, 'main');
  await attach(db, options.filePath, BACKUP_ALIAS, options.passphrase, 'failed');
  try {
    await assertEmpty(db, BACKUP_ALIAS);
    await db.exec(`SELECT sqlcipher_export('${BACKUP_ALIAS}')`);
    // sqlcipher_export copies schema and rows but not these header fields.
    await db.exec(
      `PRAGMA ${BACKUP_ALIAS}.user_version = ${schemaVersion};
       PRAGMA ${BACKUP_ALIAS}.application_id = ${BACKUP_APPLICATION_ID};`,
    );
    return { schemaVersion, ...(await counts(db, BACKUP_ALIAS)) };
  } catch (error) {
    throw asBackupError(error, 'failed', 'The backup could not be written.');
  } finally {
    await detach(db, BACKUP_ALIAS);
  }
}

/**
 * Opens the backup at `backupPath` with `passphrase`, verifies it is a readable Savora backup
 * from this or an older schema version, and copies it into a new file at `stagingPath`
 * encrypted with `stagingKey` (the device key, `x'…'` raw form). The open database is only read.
 * Migrations are not run here; they run when the staged file is opened as the live database.
 */
export async function stageRestore(
  db: SqlDriver,
  options: { backupPath: string; passphrase: string; stagingPath: string; stagingKey: string },
): Promise<BackupInfo> {
  if (options.passphrase.length === 0) {
    throw new BackupError('invalid_passphrase', 'Enter the passphrase used for this backup.');
  }
  await attach(db, options.backupPath, RESTORE_ALIAS, options.passphrase, 'wrong_passphrase');
  try {
    const info = await inspect(db, RESTORE_ALIAS);
    await attach(db, options.stagingPath, STAGING_ALIAS, options.stagingKey, 'failed');
    try {
      await assertEmpty(db, STAGING_ALIAS);
      await db.exec(`SELECT sqlcipher_export('${STAGING_ALIAS}', '${RESTORE_ALIAS}')`);
      await db.exec(`PRAGMA ${STAGING_ALIAS}.user_version = ${info.schemaVersion}`);
    } catch (error) {
      throw asBackupError(error, 'failed', 'The backup could not be restored.');
    } finally {
      await detach(db, STAGING_ALIAS);
    }
    return info;
  } finally {
    await detach(db, RESTORE_ALIAS);
  }
}

async function inspect(db: SqlDriver, alias: string): Promise<BackupInfo> {
  let applicationId: number;
  try {
    // The first read is where SQLCipher reports a wrong key if ATTACH did not already.
    const row = await db.first<{ application_id: number }>(`PRAGMA ${alias}.application_id`);
    applicationId = row?.application_id ?? 0;
  } catch (error) {
    throw wrongPassphrase(error);
  }
  if (applicationId !== BACKUP_APPLICATION_ID) {
    throw new BackupError('not_a_backup', 'This file is not a Savora backup.');
  }

  const schemaVersion = await userVersion(db, alias);
  if (schemaVersion > LATEST_SCHEMA_VERSION) {
    throw new BackupError(
      'newer_version',
      'This backup was made by a newer version of Savora. Update the app, then try again.',
    );
  }
  if (schemaVersion < 1) throw new BackupError('not_a_backup', 'This file is not a Savora backup.');

  const check = await db.all<{ quick_check: string }>(`PRAGMA ${alias}.quick_check`);
  if (check.length !== 1 || check[0]?.quick_check !== 'ok') {
    throw new BackupError('corrupt', 'This backup is damaged and cannot be restored.');
  }
  const tables = new Set(
    (
      await db.all<{ name: string }>(`SELECT name FROM ${alias}.sqlite_master WHERE type = 'table'`)
    ).map((row) => row.name),
  );
  if (!REQUIRED_TABLES.every((name) => tables.has(name))) {
    throw new BackupError('corrupt', 'This backup is incomplete and cannot be restored.');
  }
  return { schemaVersion, ...(await counts(db, alias)) };
}

async function counts(db: SqlDriver, alias: string) {
  const row = await db.first<{ accounts: number; transactions: number }>(
    `SELECT (SELECT count(*) FROM ${alias}.accounts) AS accounts,
            (SELECT count(*) FROM ${alias}.transactions) AS transactions`,
  );
  return { accountCount: row?.accounts ?? 0, transactionCount: row?.transactions ?? 0 };
}

async function userVersion(db: SqlDriver, alias: string): Promise<number> {
  const row = await db.first<{ user_version: number }>(`PRAGMA ${alias}.user_version`);
  return row?.user_version ?? 0;
}

async function attach(
  db: SqlDriver,
  path: string,
  alias: string,
  key: string,
  failure: 'wrong_passphrase' | 'failed',
): Promise<void> {
  try {
    await db.run(`ATTACH DATABASE ? AS ${alias} KEY ?`, [path, key]);
  } catch (error) {
    if (failure === 'wrong_passphrase') throw wrongPassphrase(error);
    throw new BackupError('failed', 'The backup file could not be opened.', error);
  }
}

async function detach(db: SqlDriver, alias: string): Promise<void> {
  // Best effort: ATTACH may have failed, and a detach error must not hide the original one.
  await db.exec(`DETACH DATABASE ${alias}`).catch(() => undefined);
}

async function assertEmpty(db: SqlDriver, alias: string): Promise<void> {
  const row = await db.first<{ n: number }>(`SELECT count(*) AS n FROM ${alias}.sqlite_master`);
  if ((row?.n ?? 0) > 0) throw new BackupError('failed', 'The destination file is not empty.');
}

function wrongPassphrase(detail: unknown): BackupError {
  return new BackupError(
    'wrong_passphrase',
    'The passphrase is wrong, or this file is not a Savora backup.',
    detail,
  );
}

function asBackupError(error: unknown, code: BackupErrorCode, message: string): BackupError {
  return error instanceof BackupError ? error : new BackupError(code, message, error);
}
