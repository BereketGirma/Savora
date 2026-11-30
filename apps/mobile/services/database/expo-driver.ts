import type { SqlDriver, SqlValue } from '@savora/finance-db';
import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Adapts expo-sqlite to the shared `SqlDriver` interface.
 *
 * All access is serialized through one queue on the single keyed connection. expo-sqlite's
 * `withTransactionAsync` lets unrelated queries interleave, and `withExclusiveTransactionAsync`
 * opens a second connection that would not carry the SQLCipher key, so transactions are managed
 * here with BEGIN/COMMIT while the queue guarantees nothing else runs in between.
 */
export function createExpoDriver(db: SQLiteDatabase): SqlDriver {
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task, task);
    queue = result.catch(() => undefined);
    return result;
  };

  let savepointCounter = 0;
  const direct: SqlDriver = {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params: readonly SqlValue[] = []) => ({
      changes: (await db.runAsync(sql, [...params])).changes,
    }),
    all: <T>(sql: string, params: readonly SqlValue[] = []) => db.getAllAsync<T>(sql, [...params]),
    first: <T>(sql: string, params: readonly SqlValue[] = []) =>
      db.getFirstAsync<T>(sql, [...params]),
    // Nested transactions (inside an outer one) use savepoints on the same connection.
    transaction: async (task) => {
      const name = `sp_${(savepointCounter += 1)}`;
      await db.execAsync(`SAVEPOINT ${name}`);
      try {
        const result = await task(direct);
        await db.execAsync(`RELEASE ${name}`);
        return result;
      } catch (error) {
        await db.execAsync(`ROLLBACK TO ${name}; RELEASE ${name}`);
        throw error;
      }
    },
  };

  return {
    exec: (sql) => enqueue(() => direct.exec(sql)),
    run: (sql, params) => enqueue(() => direct.run(sql, params)),
    all: (sql, params) => enqueue(() => direct.all(sql, params)),
    first: (sql, params) => enqueue(() => direct.first(sql, params)),
    transaction: (task) =>
      enqueue(async () => {
        await db.execAsync('BEGIN IMMEDIATE');
        try {
          const result = await task(direct);
          await db.execAsync('COMMIT');
          return result;
        } catch (error) {
          await db.execAsync('ROLLBACK');
          throw error;
        }
      }),
  };
}
