import type { Repositories } from '@savora/finance-db';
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
  type OpenDatabase,
  openEncryptedDatabase,
} from '@/services/database/open-database';
import { deleteBankSecrets } from '@/services/bank/secure-tokens';
import { useDataVersion } from '@/stores/data-version';

export type DatabaseState =
  | { status: 'opening' }
  | { status: 'ready'; database: OpenDatabase }
  | { status: 'error'; error: DatabaseOpenError };

interface DatabaseContextValue {
  state: DatabaseState;
  /** Closes the database, deletes it and its key, and opens a fresh empty one. */
  resetAllData: () => Promise<void>;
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

  const value = useMemo(() => ({ state, resetAllData }), [state, resetAllData]);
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
