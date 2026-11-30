import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { DbDeps, SqlDriver, SqlValue } from '../driver';
import { migrate } from '../migrations';

/** In-memory SQLite driver for tests (Node's built-in `node:sqlite`). Not shipped in apps. */
export function createNodeSqliteDriver(path = ':memory:'): SqlDriver & { close(): void } {
  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys = ON');

  const driver: SqlDriver & { close(): void } = {
    async exec(sql) {
      database.exec(sql);
    },
    async run(sql, params: readonly SqlValue[] = []) {
      const result = database.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async all<T>(sql: string, params: readonly SqlValue[] = []) {
      return database.prepare(sql).all(...params) as T[];
    },
    async first<T>(sql: string, params: readonly SqlValue[] = []) {
      return (database.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async transaction(task) {
      database.exec('BEGIN');
      try {
        const result = await task(driver);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      database.close();
    },
  };
  return driver;
}

export function createTestDeps(): DbDeps & { tick(): void } {
  let time = Date.UTC(2026, 10, 30, 12, 0, 0);
  return {
    generateId: () => randomUUID(),
    now: () => new Date(time).toISOString(),
    tick: () => {
      time += 1_000;
    },
  };
}

export async function createMigratedTestDb() {
  const db = createNodeSqliteDriver();
  const deps = createTestDeps();
  await migrate(db, deps);
  return { db, deps };
}
