import { DEFAULT_CATEGORIES } from './default-categories';
import type { DbDeps, SqlDriver } from './driver';

interface Migration {
  version: number;
  name: string;
  up: (tx: SqlDriver, deps: DbDeps) => Promise<void>;
}

/**
 * Append-only list. Never edit a released migration; add a new one instead.
 * Tables are STRICT so SQLite enforces column types; CHECK constraints mirror the Zod schemas
 * as a second line of defense.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial schema',
    up: async (tx, deps) => {
      await tx.exec(`
        CREATE TABLE accounts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('checking','savings','credit_card','cash','investment','loan','other')),
          currency TEXT NOT NULL CHECK (length(currency) = 3),
          opening_balance_minor INTEGER NOT NULL,
          created_at TEXT NOT NULL
        ) STRICT;

        CREATE TABLE categories (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('income','expense','transfer')),
          is_essential INTEGER NOT NULL CHECK (is_essential IN (0, 1)),
          minimum_spend_minor INTEGER CHECK (minimum_spend_minor IS NULL OR minimum_spend_minor >= 0),
          disruption_weight REAL NOT NULL CHECK (disruption_weight BETWEEN 0 AND 10),
          UNIQUE (type, name COLLATE NOCASE)
        ) STRICT;

        CREATE TABLE transactions (
          id TEXT PRIMARY KEY,
          account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
          category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
          date TEXT NOT NULL,
          description TEXT NOT NULL,
          amount_minor INTEGER NOT NULL CHECK (amount_minor <> 0),
          currency TEXT NOT NULL,
          merchant TEXT,
          source TEXT NOT NULL CHECK (source IN ('manual','csv_import','bank_sync')),
          external_transaction_id TEXT,
          transfer_group_id TEXT,
          created_at TEXT NOT NULL
        ) STRICT;

        CREATE INDEX transactions_account_date ON transactions (account_id, date);
        CREATE INDEX transactions_date ON transactions (date);
        CREATE INDEX transactions_category ON transactions (category_id);
        CREATE INDEX transactions_transfer_group ON transactions (transfer_group_id)
          WHERE transfer_group_id IS NOT NULL;
        CREATE INDEX transactions_external_id ON transactions (account_id, external_transaction_id)
          WHERE external_transaction_id IS NOT NULL;

        CREATE TABLE import_mappings (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          header_signature TEXT NOT NULL UNIQUE,
          mapping_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;
      `);

      for (const category of DEFAULT_CATEGORIES) {
        await tx.run(
          `INSERT INTO categories (id, name, type, is_essential, minimum_spend_minor, disruption_weight)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            deps.generateId(),
            category.name,
            category.type,
            category.isEssential ? 1 : 0,
            category.minimumSpendMinor,
            category.disruptionWeight,
          ],
        );
      }
    },
  },
  {
    version: 2,
    name: 'savings goals',
    up: async (tx) => {
      await tx.exec(`
        CREATE TABLE savings_goals (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          target_amount_minor INTEGER NOT NULL CHECK (target_amount_minor > 0),
          current_amount_minor INTEGER NOT NULL CHECK (current_amount_minor >= 0),
          currency TEXT NOT NULL CHECK (length(currency) = 3),
          deadline TEXT,
          priority TEXT NOT NULL CHECK (priority IN ('high','medium','low')),
          monthly_contribution_minor INTEGER
            CHECK (monthly_contribution_minor IS NULL OR monthly_contribution_minor >= 0),
          linked_account_id TEXT REFERENCES accounts (id) ON DELETE SET NULL,
          created_at TEXT NOT NULL
        ) STRICT;
      `);
    },
  },
  {
    version: 3,
    name: 'saved savings plans',
    up: async (tx) => {
      await tx.exec(`
        CREATE TABLE savings_scenarios (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          goal_id TEXT REFERENCES savings_goals (id) ON DELETE CASCADE,
          strategy TEXT NOT NULL CHECK (strategy IN ('fastest','balanced','comfort_first','custom')),
          target_monthly_savings_minor INTEGER NOT NULL CHECK (target_monthly_savings_minor >= 0),
          currency TEXT NOT NULL CHECK (length(currency) = 3),
          created_at TEXT NOT NULL
        ) STRICT;

        -- One active plan per goal.
        CREATE UNIQUE INDEX savings_scenarios_goal ON savings_scenarios (goal_id)
          WHERE goal_id IS NOT NULL;

        CREATE TABLE scenario_adjustments (
          id TEXT PRIMARY KEY,
          scenario_id TEXT NOT NULL REFERENCES savings_scenarios (id) ON DELETE CASCADE,
          category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
          current_monthly_spend_minor INTEGER NOT NULL CHECK (current_monthly_spend_minor >= 0),
          proposed_monthly_spend_minor INTEGER NOT NULL CHECK (proposed_monthly_spend_minor >= 0),
          UNIQUE (scenario_id, category_id)
        ) STRICT;
      `);
    },
  },
  {
    version: 4,
    name: 'recurring payments',
    up: async (tx) => {
      await tx.exec(`
        CREATE TABLE recurring_payments (
          id TEXT PRIMARY KEY,
          merchant TEXT NOT NULL,
          account_id TEXT REFERENCES accounts (id) ON DELETE SET NULL,
          category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
          expected_amount_minor INTEGER NOT NULL,
          currency TEXT NOT NULL CHECK (length(currency) = 3),
          frequency TEXT NOT NULL CHECK (frequency IN ('weekly','biweekly','monthly','quarterly','yearly')),
          next_expected_date TEXT,
          confidence REAL NOT NULL CHECK (confidence BETWEEN 0 AND 1),
          status TEXT NOT NULL CHECK (status IN ('suggested','confirmed','dismissed')),
          detection_key TEXT UNIQUE,
          created_at TEXT NOT NULL
        ) STRICT;
      `);
    },
  },
  {
    version: 5,
    name: 'bank connections',
    up: async (tx) => {
      // Access tokens are deliberately NOT stored here; they live only in secure storage.
      await tx.exec(`
        CREATE TABLE bank_connections (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL UNIQUE,
          institution_name TEXT,
          status TEXT NOT NULL CHECK (status IN ('active','error','disconnected')),
          cursor TEXT,
          last_synced_at TEXT,
          last_error TEXT,
          created_at TEXT NOT NULL
        ) STRICT;

        CREATE TABLE bank_account_links (
          connection_id TEXT NOT NULL REFERENCES bank_connections (id) ON DELETE CASCADE,
          bank_account_id TEXT NOT NULL,
          account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
          PRIMARY KEY (connection_id, bank_account_id)
        ) STRICT;
      `);
    },
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

/**
 * Brings the database up to {@link LATEST_SCHEMA_VERSION}. Each migration runs in its own
 * transaction together with its `user_version` bump, so a failure leaves the previous version.
 */
export async function migrate(driver: SqlDriver, deps: DbDeps): Promise<number> {
  const row = await driver.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > LATEST_SCHEMA_VERSION) {
    throw new Error(
      `Database schema version ${current} is newer than this app supports (${LATEST_SCHEMA_VERSION})`,
    );
  }

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    await driver.transaction(async (tx) => {
      await migration.up(tx, deps);
      await tx.exec(`PRAGMA user_version = ${migration.version}`);
    });
  }
  return LATEST_SCHEMA_VERSION;
}
