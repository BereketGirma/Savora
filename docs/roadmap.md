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

## Phase 2: Offline financial management 🔜

- `packages/finance-db`: SQLite schema, migrations, and repositories
- Database encryption with SQLCipher via `expo-sqlite` (requires an Expo development build) and a
  random key stored in `expo-secure-store`. Encryption must be verified by a test that the database
  file cannot be opened without the key.
- Account CRUD, manual transactions, categories and categorization
- CSV import: column auto-detection, manual mapping, validation, duplicate detection, review
  screen, saved mappings, and hardening against malformed or hostile files
- "Delete all local data" control
- Mobile component tests (jest-expo + React Native Testing Library)
- Introduce Zustand for shared client state if needed

## Phase 3: Savings optimization ⏳

- Savings goal management; required monthly contribution; projected completion date
- Expense flexibility settings (essential flag, minimum spend, disruption weight)
- Deterministic optimizer (minimize weighted disruption subject to the required savings, with
  per-category floors). Strategies: fastest, balanced, comfort-first, and custom
- Infeasibility explanations with realistic alternatives
- What-if scenarios (income or rent changes) and scenario comparison
- Deterministic insights on Home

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
