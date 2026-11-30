export type SqlValue = string | number | null;

/**
 * The minimal SQLite surface the repositories need. Implemented by expo-sqlite on mobile and by
 * `node:sqlite` in tests; a desktop implementation can be added without touching repositories.
 * Parameters are positional (`?`).
 */
export interface SqlDriver {
  /** Runs one or more statements without parameters. */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  /**
   * Runs `task` atomically: commits if it resolves, rolls back if it throws. Statements inside
   * must use the `tx` driver passed to the task.
   */
  transaction<T>(task: (tx: SqlDriver) => Promise<T>): Promise<T>;
}

/** Injected so repositories stay deterministic in tests. */
export interface DbDeps {
  generateId: () => string;
  /** Current instant as an ISO 8601 string. */
  now: () => string;
}
