import type { BackupInfo, Repositories } from '@savora/finance-db';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DatabaseOpenError,
  deleteAllLocalData,
  discardStagedRestore,
  type OpenDatabase,
  openEncryptedDatabase,
  replaceWithStagedRestore,
} from '@/services/database/open-database';
import { reconcileTokensAfterRestore } from '@/services/bank/bank-sync';
import { deleteBankSecrets, secureTokenStore } from '@/services/bank/secure-tokens';
import { useDataVersion } from '@/stores/data-version';

export type DatabaseState =
  | { status: 'opening' }
  | { status: 'ready'; database: OpenDatabase }
  | { status: 'error'; error: DatabaseOpenError };

interface DatabaseContextValue {
  state: DatabaseState;
  /** Closes the database, deletes it and its key, and opens a fresh empty one. */
  resetAllData: () => Promise<void>;
  /** Verifies a backup and stages it. Local data is not changed until `confirmRestore`. */
  stageRestore: (backupPath: string, passphrase: string) => Promise<BackupInfo>;
  /**
   * Replaces all local data with the staged backup. The app shows the unlocking screen while
   * this runs, so the calling screen unmounts; report the outcome with an alert.
   */
  confirmRestore: () => Promise<{ needsReconnect: number }>;
  cancelRestore: () => void;
}

const DatabaseContext = createContext<DatabaseContextValue | null>(null);

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

async function open(): Promise<DatabaseState> {
  if (isExpoGo) {
    return {
      status: 'error',
      error: new DatabaseOpenError(
        'encryption_unavailable',
        'Expo Go cannot provide encrypted storage, so Savora will not save financial data here. Run a development build with "npx expo run:ios" or "npx expo run:android".',
      ),
    };
  }
  try {
    return { status: 'ready', database: await openEncryptedDatabase() };
  } catch (error) {
    return {
      status: 'error',
      error:
        error instanceof DatabaseOpenError
          ? error
          : new DatabaseOpenError(
              'open_failed',
              'Savora could not open its local database.',
              error,
            ),
    };
  }
}

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DatabaseState>({ status: 'opening' });
  // The open connection, tracked outside render so reset can close it.
  const databaseRef = useRef<OpenDatabase | null>(null);
  const bump = useDataVersion((s) => s.bump);

  const apply = useCallback((next: DatabaseState) => {
    databaseRef.current = next.status === 'ready' ? next.database : null;
    setState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void open().then((next) => {
      if (!cancelled) apply(next);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const resetAllData = useCallback(async () => {
    const current = databaseRef.current;
    // Bank access tokens live in secure storage, keyed by connection; find them before the
    // database (which knows the connection ids) is deleted.
    const connectionIds = current
      ? (await current.repositories.bankConnections.list().catch(() => [])).map((c) => c.id)
      : [];
    apply({ status: 'opening' });
    await current?.close();
    await deleteBankSecrets(connectionIds);
    await deleteAllLocalData();
    apply(await open());
    bump();
  }, [apply, bump]);

  const stageRestore = useCallback(async (backupPath: string, passphrase: string) => {
    const current = databaseRef.current;
    if (!current) throw new Error('Database is not open');
    return current.stageRestore(backupPath, passphrase);
  }, []);

  const confirmRestore = useCallback(async () => {
    const current = databaseRef.current;
    if (!current) throw new Error('Database is not open');
    const previousConnectionIds = (
      await current.repositories.bankConnections.list().catch(() => [])
    ).map((c) => c.id);
    apply({ status: 'opening' });
    await current.close();
    let restored: OpenDatabase;
    try {
      restored = await replaceWithStagedRestore();
    } catch (error) {
      // The previous database was put back; reopen it.
      apply(await open());
      bump();
      throw error;
    }
    const result = await reconcileTokensAfterRestore(
      restored.repositories,
      secureTokenStore,
      previousConnectionIds,
    ).catch(() => ({ needsReconnect: 0 }));
    apply({ status: 'ready', database: restored });
    bump();
    return result;
  }, [apply, bump]);

  const cancelRestore = useCallback(() => {
    try {
      discardStagedRestore();
    } catch {
      // Best effort; the next launch removes it too.
    }
  }, []);

  const value = useMemo(
    () => ({ state, resetAllData, stageRestore, confirmRestore, cancelRestore }),
    [state, resetAllData, stageRestore, confirmRestore, cancelRestore],
  );
  return <DatabaseContext.Provider value={value}>{children}</DatabaseContext.Provider>;
}

export function useDatabase(): DatabaseContextValue {
  const context = useContext(DatabaseContext);
  if (!context) throw new Error('useDatabase must be used inside DatabaseProvider');
  return context;
}

/** Repositories for the open database. Only call below the ready gate in the root layout. */
export function useRepositories(): Repositories {
  const { state } = useDatabase();
  if (state.status !== 'ready') throw new Error('Database is not ready');
  return state.database.repositories;
}
