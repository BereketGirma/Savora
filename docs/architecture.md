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
┌──────────────────────────────────────────────────────────────┐
│ apps/mobile (Expo + Expo Router)                             │
│   app/          routes & screens (thin)                      │
│   components/   presentational, typed, accessible            │
│   services/     pure view-model builders (no React)          │
│   demo/         isolated fictional dataset                   │
└───────────────┬──────────────────────────────────────────────┘
                │ imports
┌───────────────▼───────────────┐   ┌──────────────────────────┐
│ @savora/finance-core          │──►│ @savora/finance-models   │
│ money, cash flow, balances,   │   │ Zod schemas + TS types   │
│ goal progress (pure, tested)  │   │ (trust-boundary parsing) │
└───────────────────────────────┘   └──────────────────────────┘
        ▲ future consumers: apps/desktop, CLI tools, Phase 5 AI tool layer
```

Planned additions (not yet created):

| Component                 | Phase | Purpose                                                           |
| ------------------------- | ----- | ----------------------------------------------------------------- |
| `packages/finance-db`     | 2     | SQLite schema, migrations, and repositories (SQLCipher on mobile) |
| `services/bank-connector` | 4     | Minimal server that holds Plaid secrets and exchanges tokens      |
| `apps/desktop`            | 6     | Electron + React shell reusing the shared packages                |

## Dependency rules

- `finance-models` depends only on `zod`.
- `finance-core` depends only on `finance-models` (types). It must not import React, React
  Native, Expo, storage, or network modules. ESLint enforces this for `packages/**`.
- `apps/mobile/services` may import shared packages but not React or React Native, which keeps
  them unit-testable in Node.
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

## Mobile app

- **Navigation:** Expo Router. The root `Stack` contains a `(tabs)` group with Home, Activity,
  Goals, Advisor, and Settings, using `Tabs` from `expo-router/js-tabs`.
- **Styling:** React Native `StyleSheet` with typed theme tokens. See
  [ADR 0004](decisions/0004-styling-stylesheet-tokens.md).
- **State:** local component state is sufficient in Phase 1. Zustand will be introduced when there
  is genuinely shared client state (for example, the active database session and preferences in
  Phase 2).
- **Data flow:** a screen obtains a `FinanceDataset` (currently only the opt-in demo dataset),
  passes it to `buildDashboard`, which calls `finance-core`, and renders the resulting view
  model. Phase 2 swaps the dataset source for the encrypted local database. `FinanceDataset.source`
  travels with the data so the UI can always label demo figures.

## Testing

- Vitest runs `packages/*/src/**/*.test.ts` and `apps/mobile/services/**/*.test.ts`.
- `finance-core` functions are tested for correctness, edge cases (empty input, overflow, currency
  mismatch, fractional amounts), and the product-brief example ($3,200 income / $2,450 expenses).
- The demo dataset is validated against the shared schemas in tests.
- React Native component tests (jest-expo + RNTL) are planned for Phase 2.
