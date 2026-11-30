import type { Repositories } from '@savora/finance-db';
import { useCallback, useEffect, useState } from 'react';
import { useDataVersion } from '@/stores/data-version';
import { useRepositories } from './database-context';

export type QueryState<T> =
  | { status: 'loading'; data?: T }
  | { status: 'success'; data: T }
  | { status: 'error'; error: Error; data?: T };

type QueryKeyPart = string | number | boolean | null | undefined;

/**
 * Loads data from the local database and reloads it after any write (see `useMutation`) or when
 * `deps` change. Previous data is kept while reloading to avoid flicker.
 */
export function useQuery<T>(
  load: (repos: Repositories) => Promise<T>,
  deps: readonly QueryKeyPart[],
): QueryState<T> {
  const repos = useRepositories();
  const version = useDataVersion((s) => s.version);
  const key = JSON.stringify([version, ...deps]);
  const [result, setResult] = useState<{ key: string | null; data?: T; error?: Error }>({
    key: null,
  });

  useEffect(() => {
    let cancelled = false;
    load(repos).then(
      (data) => {
        if (!cancelled) setResult({ key, data });
      },
      (error: unknown) => {
        if (cancelled) return;
        setResult((previous) => ({
          key,
          data: previous.data,
          error: error instanceof Error ? error : new Error(String(error)),
        }));
      },
    );
    return () => {
      cancelled = true;
    };
    // `load` is intentionally excluded; its inputs are captured by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repos, key]);

  if (result.key !== key) return { status: 'loading', data: result.data };
  if (result.error) return { status: 'error', error: result.error, data: result.data };
  return { status: 'success', data: result.data as T };
}

/** Runs a write against the repositories, then notifies every `useQuery` to reload. */
export function useMutation() {
  const repos = useRepositories();
  const bump = useDataVersion((s) => s.bump);
  return useCallback(
    async <T>(write: (repos: Repositories) => Promise<T>): Promise<T> => {
      try {
        return await write(repos);
      } finally {
        bump();
      }
    },
    [repos, bump],
  );
}
