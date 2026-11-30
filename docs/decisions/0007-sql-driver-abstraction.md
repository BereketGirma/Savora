# 0007: Repositories behind a minimal SQL driver interface

- **Status:** Accepted (2026-11-30)

## Context

Persistence logic (schema, migrations, queries, transfer and import atomicity) is
business-critical and needs fast, real-SQLite tests. It must also be reusable by the future
desktop app, which will not use `expo-sqlite`.

## Decision

- `@savora/finance-db` defines `SqlDriver` (`exec`, `run`, `all`, `first`, `transaction`) with
  positional parameters, and implements migrations and repositories against it. It has no Expo
  or React Native imports.
- Mobile provides `createExpoDriver` (expo-sqlite). Tests use `createNodeSqliteDriver`
  (Node's built-in `node:sqlite`, in-memory). That helper lives under `src/test-utils` and is not
  exported from the package entry point.
- Tables are `STRICT`, with `CHECK` constraints mirroring the Zod schemas. Repositories still
  validate every write with Zod first.
- Migrations are append-only and tracked with `PRAGMA user_version`. Each migration runs in a
  transaction with its version bump. A database from a newer app version is refused.
- IDs and timestamps are injected (`DbDeps`) for deterministic tests.

## Consequences

The same SQL runs in tests and on device. SQLite version differences between Node and SQLCipher
are possible, so features newer than the SQLite bundled with SQLCipher must not be used. STRICT
tables need SQLite 3.37 or newer, which both environments satisfy.
