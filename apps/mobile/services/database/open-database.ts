import {
  type BackupInfo,
  createRepositories,
  exportBackup,
  migrate,
  type Repositories,
  stageRestore,
} from '@savora/finance-db';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { pathToFileUri } from '../backup/backup-files';
import { createExpoDriver } from './expo-driver';
import { deleteDatabaseKey, getOrCreateDatabaseKey } from './encryption-key';

const DATABASE_NAME = 'savora.db';
/** A verified backup re-keyed with the device key, waiting for the user to confirm the restore. */
const STAGING_NAME = 'savora-restore.db';
/** The live database, set aside during a restore until the restored one opens. */
const PREVIOUS_NAME = 'savora-previous.db';
const SIDECAR_SUFFIXES = ['', '-wal', '-shm', '-journal'];

function databasePath(name: string): string {
  const directory: unknown = SQLite.defaultDatabaseDirectory;
  if (typeof directory !== 'string' || directory.length === 0) {
    throw new Error('The database directory is unavailable');
  }
  return `${directory.replace(/\/+$/, '')}/${name}`;
}

const databaseFile = (name: string) => new File(pathToFileUri(databasePath(name)));

function deleteDatabaseFiles(name: string): void {
  for (const suffix of SIDECAR_SUFFIXES) {
    const file = databaseFile(name + suffix);
    if (file.exists) file.delete();
  }
}

async function moveDatabaseFiles(from: string, to: string): Promise<void> {
  deleteDatabaseFiles(to);
  for (const suffix of SIDECAR_SUFFIXES) {
    const file = databaseFile(from + suffix);
    if (file.exists) await file.move(databaseFile(to + suffix));
  }
}

/**
 * Repairs the file layout if the app stopped in the middle of a restore: puts the previous
 * database back if the restored one never arrived, and drops an unconfirmed staged restore.
 */
async function recoverInterruptedRestore(): Promise<void> {
  if (!databaseFile(DATABASE_NAME).exists && databaseFile(PREVIOUS_NAME).exists) {
    await moveDatabaseFiles(PREVIOUS_NAME, DATABASE_NAME);
  }
  deleteDatabaseFiles(STAGING_NAME);
}

export type DatabaseErrorCode =
  /** The app binary was built without SQLCipher (e.g. Expo Go). We refuse to store data. */
  | 'encryption_unavailable'
  /** The database exists but cannot be decrypted with the stored key. */
  | 'cannot_decrypt'
  | 'open_failed';

export class DatabaseOpenError extends Error {
  constructor(
    readonly code: DatabaseErrorCode,
    message: string,
    /** Underlying error, shown only in development builds. */
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'DatabaseOpenError';
  }
}

export interface OpenDatabase {
  repositories: Repositories;
  /** SQLCipher version reported by the linked library, proving encryption is active. */
  cipherVersion: string;
  close(): Promise<void>;
  /** Writes an encrypted copy of the database to a new file at `filePath` (ADR 0010). */
  exportBackup(filePath: string, passphrase: string): Promise<BackupInfo>;
  /**
   * Verifies the backup at `backupPath` and stages it, re-encrypted with the device key, for
   * {@link replaceWithStagedRestore}. The live database is only read.
   */
  stageRestore(backupPath: string, passphrase: string): Promise<BackupInfo>;
}

/**
 * Opens the encrypted database. Fails closed: if SQLCipher is not linked, `PRAGMA key` would be
 * silently ignored and data written in plaintext, so we verify `PRAGMA cipher_version` first and
 * refuse to continue without it.
 */
export async function openEncryptedDatabase(): Promise<OpenDatabase> {
  const { keyHex } = await getOrCreateDatabaseKey();
  await recoverInterruptedRestore();
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);

  try {
    const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (!cipher?.cipher_version) {
      throw new DatabaseOpenError(
        'encryption_unavailable',
        'This build of Savora does not include encrypted storage, so no financial data can be saved. Use a development build (npx expo run:ios / run:android) instead of Expo Go.',
      );
    }

    // Raw 256-bit key (x'…' form) skips passphrase derivation; the key never appears in logs.
    await db.execAsync(`PRAGMA key = "x'${keyHex}'"`);
    try {
      await db.getFirstAsync('SELECT count(*) FROM sqlite_master');
    } catch {
      throw new DatabaseOpenError(
        'cannot_decrypt',
        'Your local data could not be unlocked. This happens if the encryption key was removed from secure storage (for example after restoring the device). The data cannot be recovered without that key.',
      );
    }
    await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');

    const driver = createExpoDriver(db);
    const deps = { generateId: randomUUID, now: () => new Date().toISOString() };
    await migrate(driver, deps);
    // The database opened, so a copy set aside by a finished restore is no longer needed.
    deleteDatabaseFiles(PREVIOUS_NAME);

    return {
      repositories: createRepositories(driver, deps),
      cipherVersion: cipher.cipher_version,
      close: () => db.closeAsync(),
      exportBackup: (filePath, passphrase) => exportBackup(driver, { filePath, passphrase }),
      stageRestore: async (backupPath, passphrase) => {
        deleteDatabaseFiles(STAGING_NAME);
        try {
          return await stageRestore(driver, {
            backupPath,
            passphrase,
            stagingPath: databasePath(STAGING_NAME),
            stagingKey: `x'${keyHex}'`,
          });
        } catch (error) {
          deleteDatabaseFiles(STAGING_NAME);
          throw error;
        }
      },
    };
  } catch (error) {
    await db.closeAsync().catch(() => undefined);
    if (error instanceof DatabaseOpenError) throw error;
    throw new DatabaseOpenError('open_failed', 'Savora could not open its local database.', error);
  }
}

/** Deletes a staged restore the user did not confirm. */
export function discardStagedRestore(): void {
  deleteDatabaseFiles(STAGING_NAME);
}

/**
 * Replaces the live database with the staged restore and opens it, running migrations if the
 * backup came from an older version. The caller must close the current database first. The old
 * database is kept aside until the restored one opens; if opening fails, it is put back.
 */
export async function replaceWithStagedRestore(): Promise<OpenDatabase> {
  if (!databaseFile(STAGING_NAME).exists) {
    throw new DatabaseOpenError('open_failed', 'There is no verified backup waiting to restore.');
  }
  await moveDatabaseFiles(DATABASE_NAME, PREVIOUS_NAME);
  await moveDatabaseFiles(STAGING_NAME, DATABASE_NAME);
  try {
    return await openEncryptedDatabase();
  } catch (error) {
    deleteDatabaseFiles(DATABASE_NAME);
    await moveDatabaseFiles(PREVIOUS_NAME, DATABASE_NAME);
    throw error;
  }
}

/**
 * Permanently deletes the local database and its key. Irreversible by design; the caller must
 * close any open connection first and obtain explicit user confirmation.
 */
export async function deleteAllLocalData(): Promise<void> {
  await SQLite.deleteDatabaseAsync(DATABASE_NAME).catch((error: unknown) => {
    // A missing database file is fine; anything else must surface.
    if (!(error instanceof Error && /not found|does not exist|no such file/i.test(error.message))) {
      throw error;
    }
  });
  deleteDatabaseFiles(STAGING_NAME);
  deleteDatabaseFiles(PREVIOUS_NAME);
  await deleteDatabaseKey();
}
