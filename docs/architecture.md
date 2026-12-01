# Architecture

## Goals

1. **Local-first.** All storage, categorization, calculation, and (later) AI inference run on the
   device. Without a network connection, the app keeps working fully.
2. **Reusable core.** Financial logic must run unchanged in the mobile app, a future Electron
   desktop app, CLI utilities, and tests.
3. **Explainable, deterministic numbers.** Every figure shown to the user comes from a tested pure
   function, never from an LLM.
4. **Simplicity.** This is a personal app. Avoid infrastructure that a single user doesn't need.

## Layers

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ apps/mobile (Expo + Expo Router)                                         │
│   app/          routes & screens (thin)                                  │
│   components/   presentational, typed, accessible                        │
│   hooks/        database context, useQuery/useMutation                   │
│   stores/       Zustand: data-version counter that triggers re-queries   │
│   services/     pure view models (Vitest) + database/ (expo-sqlite glue) │
│   demo/         isolated fictional dataset                               │
└──────┬──────────────────────┬────────────────────────────┬───────────────┘
       │                      │                            │
┌──────▼──────────────┐ ┌─────▼────────────────┐ ┌─────────▼──────────────┐
│ @savora/finance-db  │ │ @savora/finance-     │ │ @savora/finance-core   │
│ SqlDriver interface │ │ import               │ │ money, cash flow,      │
│ migrations, repos   │ │ CSV parse, detect,   │ │ balances, goals,       │
│ (node:sqlite tests) │ │ map → drafts         │ │ merchant keys, dupes   │
└──────┬──────────────┘ └─────┬────────────────┘ └─────────┬──────────────┘
       └──────────────────────┴──────────┬─────────────────┘
                              ┌──────────▼─────────────┐
                              │ @savora/finance-models │
                              │ Zod schemas + types    │
                              └────────────────────────┘
```

None of the packages import React, React Native, or Expo, so all of them can be reused by the
future desktop app, CLI tools, and the Phase 5 AI tool layer.

`services/bank-connector` is a separate Node process (run on your own computer) that holds the
Plaid secret and relays bank data. It depends on `finance-models` (the shared API contract) and
`finance-core` (exact amount parsing). See [ADR 0009](decisions/0009-bank-connector.md).

Planned addition: `apps/desktop` (Phase 6), an Electron + React shell reusing the shared packages.

## Dependency rules

- `finance-models` depends only on `zod`.
- `finance-core` depends only on `finance-models`.
- `finance-import` depends on `finance-core` and `finance-models`. It is pure string processing
  with no I/O; reading files is the app's job.
- `finance-db` depends on `finance-core` and `finance-models`, and talks to SQLite only through
  the `SqlDriver` interface ([ADR 0007](decisions/0007-sql-driver-abstraction.md)).
- ESLint blocks `react`, `react-native`, and `expo*` imports throughout `packages/**`.
- `apps/mobile/services` (except `services/database/`, `services/bank/secure-tokens.ts`, and
  `read-csv-file.ts`, which wrap native modules) must not import React or React Native, which
  keeps them unit-testable in Node. Bank sync logic takes a `TokenStore` interface, so its tests
  run against the real connector (mock mode) and in-memory SQLite.
- Screens compose components and call services. Business logic does not live in components.

## Workspace mechanics

- npm workspaces (`apps/*`, `packages/*`). See [ADR 0001](decisions/0001-monorepo-npm-workspaces.md).
- Shared packages are consumed **as TypeScript source** (`"main": "./src/index.ts"`). Expo's Metro
  config (SDK 52+) detects the monorepo automatically, so there is no custom `metro.config.js` and
  no package build step.
- A root `overrides` entry pins `react` to the version Expo SDK 58 expects, which prevents a
  duplicate React install when transitive dependencies request a newer patch release.
- Tooling (ESLint, Prettier, Vitest, TypeScript base config) lives at the root.

## Data model

All entities live in `packages/finance-models` as Zod schemas, and types are inferred from them:
`Account`, `Transaction`, `Category`, `Budget`, `SavingsGoal`, `RecurringPayment`,
`SavingsScenario`, `ScenarioAdjustment`.

Conventions and deviations from the original brief:

| Decision                                                                          | Reason                                                                                                   |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Monetary fields end in `Minor` (`openingBalanceMinor`, not `openingBalance`)      | Makes the unit explicit at every call site ([ADR 0003](decisions/0003-integer-minor-units.md)).          |
| `Transaction.amountMinor` is signed (+ inflow, − outflow) and non-zero            | One field encodes direction; zero-value rows have no cash-flow meaning.                                  |
| Transfers are identified by `transferGroupId`                                     | Both legs share an ID, so transfers are excluded from income/spending but still change account balances. |
| `Transaction.source` ∈ `manual`, `csv_import`, `bank_sync`                        | Supports provenance and duplicate detection later.                                                       |
| Nullable rather than optional fields                                              | Maps cleanly to SQLite columns and makes absence explicit.                                               |
| `SavingsGoal.priority` is `high`/`medium`/`low`; `monthlyContributionMinor` added | Supports the goal features in the brief. Projected completion is derived, never stored.                  |
| `Category.disruptionWeight` ∈ [0, 10], `minimumSpendMinor` nullable               | Inputs for the Phase 3 optimizer.                                                                        |
| `RecurringPayment.status` ∈ `suggested`/`confirmed`/`dismissed`                   | Detection never auto-confirms; the user decides.                                                         |
| `ScenarioAdjustment` stores current and proposed monthly spend                    | Scenarios are hypothetical and never mutate real records.                                                |
| Dates are `YYYY-MM-DD` strings; instants are ISO 8601 with offset                 | Avoids time-zone drift for calendar dates.                                                               |
| IDs are UUIDs generated on-device                                                 | No server issues IDs.                                                                                    |

## Persistence

- SQLite via `expo-sqlite` with SQLCipher. See [ADR 0006](decisions/0006-encrypted-local-database.md)
  and [docs/privacy.md](privacy.md).
- Tables: `accounts`, `categories` (seeded with editable defaults), `transactions`,
  `import_mappings`, `savings_goals` (migration 2), `savings_scenarios` +
  `scenario_adjustments` (migration 3, saved plans), `recurring_payments` (migration 4, user
  decisions only; suggestions are recomputed), and `bank_connections` + `bank_account_links`
  (migration 5; **no tokens**). All are `STRICT`, with `CHECK` constraints mirroring the Zod
  schemas. A `Budget` table arrives with the feature that uses it.
- A goal may link to an account (`ON DELETE SET NULL`). Its saved amount is then that account's
  balance, so progress follows real transactions.
- Each goal has at most one saved plan (partial unique index). It is deleted with its goal, and an
  adjustment is deleted with its category.
- Deleting an account deletes its transactions (`ON DELETE CASCADE`) and turns surviving transfer
  legs in other accounts into ordinary transactions. Deleting a category makes its transactions
  uncategorized.
- Account balances are computed with `SUM` in SQLite (exact 64-bit integers). A test asserts that
  this matches `finance-core`'s `accountBalanceMinor`.

## Savings planning

Design and math: [ADR 0008](decisions/0008-savings-optimizer.md). All of it lives in
`finance-core` (`baseline`, `optimizer`, `goal-plan`, `allocation`, `explain`, `insights`,
`adherence`). The app only loads data (`services/goal-planning.ts`, `services/home-insights.ts`)
and renders results.

```text
transactions ─► selectBaselineMonths ─► computeBaseline ─► (applyWhatIf) ─┐
  (3 recent + 12-month lookback for irregular costs)                      │
categories ─► flexibility settings (essential, minimum, weight) ─────────┤
goals ─► planGoal (target per month) ─► allocateSurplus (priority order) ─┴─► planGoal per goal
                                                                            ├─► optimizeSavings
                                                                            └─► explainGoalPlan
saved plan + this month's spending ─► trackAdherence
dashboard month + baseline + goal statuses ─► generateInsights (Home)
```

## CSV import pipeline

```text
pick file ─► parseCsv ─► detectMapping / saved mapping ─► user edits mapping (live preview)
   (app)     (limits,     (headers, content, date order,
             delimiter)    decimal separator)
         ─► applyMapping ─► detectDuplicates + category suggestions ─► review ─► importDrafts
            (exact drafts    (against the account's existing rows       (user     (one atomic
             or row errors)   ±3 days; in-file repeats)                  toggles)   transaction)
```

- Hard limits: 5 MB, 20,000 rows, 100 columns, and 2,000 characters per field. Unterminated
  quotes fail with a line number. Control characters are stripped.
- Amounts are parsed from strings to minor units without floating point. Ambiguous digit
  grouping and excess decimal places are rejected rather than rounded.
- Ambiguous date order (01/02/2026) is surfaced for the user to confirm.
- Duplicate detection is deterministic. Each existing transaction can match at most one
  imported row, with the strongest rules applied first. Likely duplicates start excluded and
  possible duplicates start included; the user decides either way.
- Categories are suggested from the user's own most recent choice for the same merchant key.
  Nothing is sent anywhere.
- The picker's cached copy of the CSV is deleted right after reading.

## Mobile app

- **Navigation:** Expo Router. The root `Stack` contains the `(tabs)` group (Home, Activity,
  Goals, Advisor, Settings) plus modal form routes (`account-form`, `transaction-form`,
  `transfer-form`, `category-form`) and the `categories` and `import` screens.
- **Startup gate:** `DatabaseProvider` opens the encrypted database, and `DatabaseGate` renders
  the app only when it is ready. Otherwise it shows a clear explanation, for example in Expo Go or
  when the database can't be decrypted.
- **Data access:** `useQuery(load, deps)` reads through the repositories. `useMutation()` writes
  and then bumps a Zustand `version` counter, so every mounted query reloads. There is no
  separate cache layer.
- **Forms:** a loader component fetches the record, then renders a form that initializes its
  state once from props. Repository `ValidationError`s are shown to the user; other errors get a
  generic message.
- **Styling:** React Native `StyleSheet` with typed theme tokens. See
  [ADR 0004](decisions/0004-styling-stylesheet-tokens.md).
- **Dashboard data:** Home summarizes the latest month that has transactions, in the primary
  currency (the one most accounts use). Other-currency transactions are counted and noted, not
  converted. The demo dataset remains available as a labeled preview when there is no data.

## Testing

- Vitest runs `packages/*/src/**/*.test.ts` and `apps/mobile/services/**/*.test.ts`.
- `finance-db` tests run migrations and repositories against real SQLite (`node:sqlite`,
  in-memory). They cover constraints, cascades, transfers, atomic imports, search escaping, and
  pagination.
- `finance-import` tests cover RFC 4180 edge cases, limits, hostile input, several bank layouts
  (signed, split debit/credit, headerless semicolon with comma decimals, and credit-card sign
  inversion), and exact amount parsing.
- `finance-core` functions are tested for correctness, edge cases (empty input, overflow, currency
  mismatch, fractional amounts), and the product-brief example ($3,200 income / $2,450 expenses).
- The demo dataset is validated against the shared schemas in tests.
- React Native component tests (jest-expo + RNTL) are not set up yet. Encryption is verified
  manually on a simulator build (see `docs/privacy.md`).
