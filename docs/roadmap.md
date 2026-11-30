# Roadmap

Status legend: ✅ done · 🔜 next · ⏳ later

## Phase 1: Mobile foundation ✅

- ✅ npm workspaces monorepo, strict TypeScript, ESLint, Prettier, Vitest
- ✅ Expo SDK 58 app with Expo Router and five tabs (Home, Activity, Goals, Advisor, Settings)
- ✅ Theme tokens (purple accent, neutral surfaces) and reusable components
- ✅ Shared Zod data models for all core entities
- ✅ `finance-core`: integer money helpers, cash-flow summary, category spending, balances, goal progress
- ✅ Home dashboard rendered from an opt-in, clearly labeled demo dataset
- ✅ Documentation and ADRs

## Phase 2: Offline financial management ✅ (with follow-ups)

- ✅ `packages/finance-db`: STRICT SQLite schema, append-only migrations, repositories, and
  real-SQLite tests
- ✅ SQLCipher encryption with a SecureStore key, failing closed without SQLCipher. Verified
  manually on an iOS simulator
- ✅ Accounts (create, edit, delete with cascade) with exact SQL balances
- ✅ Manual transactions, transfers (two linked legs), and editable categories with an essential
  flag
- ✅ CSV import: delimiter, header, column, date-order, and decimal detection; manual mapping with
  live preview; validation; duplicate detection; review screen; saved mappings; size, row,
  column, and field limits
- ✅ Category suggestions from the user's own history (deterministic, on-device)
- ✅ "Delete all local data" (database file + key)
- ✅ Zustand used for the data-version store
- 🔜 Follow-ups:
  - Exercise the form and import screens by hand on the simulator
  - Verify encryption on Android and on a physical iPhone
  - Mobile component tests (jest-expo + React Native Testing Library)
  - Native date picker
  - Bulk re-categorization UI ("apply to all from this merchant")
  - Automatic transfer matching between imported accounts
  - Encrypted export/backup design

## Phase 3: Savings optimization ✅ (with follow-ups)

- ✅ Savings goals: create, edit, delete, priority, deadline or monthly amount, and optional
  linking to an account balance
- ✅ Typical-month baseline from up to three completed months
- ✅ Required monthly contribution (rounded up), projected completion date, and status
- ✅ Expense flexibility settings: essential flag, minimum monthly spend, and "how hard to cut"
- ✅ Deterministic optimizer with fastest, balanced, comfort-first, and custom strategies.
  See [ADR 0008](decisions/0008-savings-optimizer.md)
- ✅ Out-of-reach explanations with alternatives (later deadline, lower target, extra income)
- ✅ Several goals funded in priority order from one surplus
- ✅ What-if scenarios (income and per-category changes) and strategy comparison
- ✅ Irregular and annual expenses smoothed over a 12-month lookback
- ✅ Deterministic insights on Home
- ✅ Saved plans (`SavingsScenario`) with monthly adherence tracking
- 🔜 Remaining:
  - Walk through [the manual test checklist](manual-test-checklist.md) on a device
  - Mobile component tests (jest-expo + React Native Testing Library) to automate parts of it

## Phase 4: Banking integration ⏳

- `services/bank-connector`: minimal server holding Plaid credentials. It performs the
  `link_token` and `public_token` exchanges and never stores transactions longer than needed
- Explicit, per-account opt-in; sync status; disconnect and revoke; local data deletion as a
  separate action
- Recurring payment detection (merchant normalization, interval and amount consistency,
  confidence scores, user confirmation)

## Phase 5: Local AI ⏳

- Evaluate small on-device models (llama.cpp-compatible) for size, speed, and quality
- Read-only tool interface over `finance-core` results. The model explains and never computes
  authoritative figures or writes data
- Privacy tests (no network) and accuracy tests (numbers in answers match the engine)

## Phase 6: Desktop ⏳

- Electron + React app reusing `finance-models` and `finance-core`
- Local database on desktop; optional, user-controlled device-to-device portability
