import { createRepositories, migrate, type Repositories } from '@savora/finance-db';
import { randomUUID } from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { createExpoDriver } from './expo-driver';
import { deleteDatabaseKey, getOrCreateDatabaseKey } from './encryption-key';

const DATABASE_NAME = 'savora.db';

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
}

/**
 * Opens the encrypted database. Fails closed: if SQLCipher is not linked, `PRAGMA key` would be
 * silently ignored and data written in plaintext, so we verify `PRAGMA cipher_version` first and
 * refuse to continue without it.
 */
export async function openEncryptedDatabase(): Promise<OpenDatabase> {
  const { keyHex } = await getOrCreateDatabaseKey();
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

    return {
      repositories: createRepositories(driver, deps),
      cipherVersion: cipher.cipher_version,
      close: () => db.closeAsync(),
    };
  } catch (error) {
    await db.closeAsync().catch(() => undefined);
    if (error instanceof DatabaseOpenError) throw error;
    throw new DatabaseOpenError('open_failed', 'Savora could not open its local database.', error);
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
  await deleteDatabaseKey();
}
