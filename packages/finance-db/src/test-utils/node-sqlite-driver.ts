import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { DbDeps, SqlDriver, SqlValue } from '../driver';
import { migrate } from '../migrations';

const SQLCIPHER_EXPORT = /^\s*SELECT sqlcipher_export\('(\w+)'(?:,\s*'(\w+)')?\)\s*$/;

/**
 * Test stand-in for SQLCipher's `sqlcipher_export(target[, source])`, which `node:sqlite` lacks:
 * copies the schema and rows of `source` into the empty attached database `target`. It does not
 * encrypt anything; the real function is checked by `scripts/sqlcipher-backup-check`.
 */
function emulateSqlcipherExport(database: DatabaseSync, target: string, source: string): void {
  const objects = database
    .prepare(
      `SELECT type, name, sql FROM "${source}".sqlite_master
       WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid`,
    )
    .all() as { type: string; name: string; sql: string }[];
  const qualify = (sql: string) =>
    sql.replace(/^CREATE (UNIQUE )?(TABLE|INDEX) /, (m) => `${m}"${target}".`);
  database.exec('PRAGMA foreign_keys = OFF');
  try {
    for (const table of objects.filter((o) => o.type === 'table')) {
      database.exec(qualify(table.sql));
      database.exec(
        `INSERT INTO "${target}"."${table.name}" SELECT * FROM "${source}"."${table.name}"`,
      );
    }
    for (const index of objects.filter((o) => o.type === 'index'))
      database.exec(qualify(index.sql));
  } finally {
    database.exec('PRAGMA foreign_keys = ON');
  }
}

/** In-memory SQLite driver for tests (Node's built-in `node:sqlite`). Not shipped in apps. */
export function createNodeSqliteDriver(path = ':memory:'): SqlDriver & { close(): void } {
  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys = ON');

  const driver: SqlDriver & { close(): void } = {
    async exec(sql) {
      const exportCall = SQLCIPHER_EXPORT.exec(sql);
      if (exportCall) {
        emulateSqlcipherExport(database, exportCall[1]!, exportCall[2] ?? 'main');
        return;
      }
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
