# Savora

Savora is a privacy-first, local-first personal finance planner for iOS and Android (desktop later).
Its goal is to turn transaction data into **actionable, explainable savings plans**: how much you
can realistically save, which expenses are flexible, and whether a goal is achievable. It does more
than show where money went.

- **Your data stays on your device.** No cloud backend, no analytics, no hosted AI.
- **Deterministic math.** Every figure comes from tested TypeScript functions using integer minor
  units (cents), never from an LLM.
- **Works offline.** Internet access is never required for core features.

> **Status: Phase 4 (banking integration, mock mode).** You can track accounts and transactions
> (manually, from bank CSVs, or synced through your own bank connector), see detected recurring
> payments, set savings goals, and get deterministic, explained plans. Everything is stored in an
> **encrypted** on-device database. Bank sync currently works with the built-in mock bank; real
> banks need Plaid keys and the Plaid Link screen. AI is not built yet. See
> [Current limitations](#current-limitations) and [docs/roadmap.md](docs/roadmap.md).

## Requirements

| Tool    | Version                                                        |
| ------- | -------------------------------------------------------------- |
| Node.js | 22 LTS or newer (`.nvmrc` pins 22)                             |
| npm     | 10+ (ships with Node 22)                                       |
| iOS     | Xcode with an iOS simulator, plus CocoaPods                    |
| Android | Android Studio with an emulator (not yet verified for Phase 2) |

Savora stores data with SQLCipher, which **Expo Go does not include**. You need a
[development build](https://docs.expo.dev/develop/development-builds/introduction/). In Expo Go,
the app starts but deliberately refuses to store data and explains why.

## Getting started

```bash
npm install             # installs every workspace from the repo root
npm run mobile:ios      # builds the native iOS app (first run takes several minutes) and starts Metro
# or: npm run mobile:android
```

After the first native build, `npm run mobile` starts Metro for the installed app. Rebuild with
`mobile:ios` / `mobile:android` whenever native dependencies or `app.json` plugins change.

Start in **Activity → Add account**, then add transactions or use **Import CSV**. With no data,
Home offers a **Preview with demo data** option, which is clearly labeled and never saved.

## Commands

Run everything from the repository root.

| Command                  | What it does                                                                   |
| ------------------------ | ------------------------------------------------------------------------------ |
| `npm run mobile`         | Start Metro for an installed development build                                 |
| `npm run mobile:ios`     | Build and run the iOS development build                                        |
| `npm run mobile:android` | Build and run the Android development build                                    |
| `npm run connector`      | Start the optional bank connector ([setup](services/bank-connector/README.md)) |
| `npm run typecheck`      | Strict `tsc --noEmit` in every workspace                                       |
| `npm run lint`           | ESLint (Expo config + project rules) across the monorepo                       |
| `npm run lint:fix`       | ESLint with autofix                                                            |
| `npm run format`         | Prettier write                                                                 |
| `npm run format:check`   | Prettier check                                                                 |
| `npm test`               | Vitest: shared packages, real-SQLite repository tests, mobile services         |
| `npm run validate`       | typecheck → lint → format check → tests (run before committing)                |

Mobile-only, from `apps/mobile`: `npx expo-doctor` (dependency health) and
`npx expo install <pkg>` (**always** use this to add Expo/RN packages so versions match the SDK).

## Repository layout

```text
savora/
├── apps/
│   ├── mobile/                 Expo + Expo Router app (iOS/Android)
│   │   ├── app/                Routes: (tabs)/, form modals, categories, import
│   │   ├── components/         Reusable, typed UI components (PascalCase files)
│   │   ├── hooks/              Database context, useQuery / useMutation
│   │   ├── services/           Pure view-model logic (Vitest) + database/ native glue
│   │   ├── stores/             Zustand data-version store
│   │   ├── demo/               Isolated, fictional demo dataset (never persisted)
│   │   ├── theme/              Color, spacing, radius, and typography tokens
│   │   └── assets/
│   └── desktop/README.md       Future Electron app (not started)
├── packages/
│   ├── finance-models/         Zod schemas + inferred types for all entities
│   ├── finance-core/           Money math, cash flow, merchant keys, duplicate detection
│   ├── finance-import/         CSV parsing, column detection, row validation
│   └── finance-db/             SQLite migrations + repositories behind a driver interface
├── services/
│   └── bank-connector/         Optional local, stateless Plaid bridge (holds the Plaid secret)
├── docs/                       architecture, roadmap, privacy, decisions/ (ADRs)
├── CLAUDE.md                   Context and rules for AI coding sessions
├── eslint.config.mjs · vitest.config.mts · tsconfig.base.json · .prettierrc.json
└── package.json                npm workspaces root
```

None of the packages depend on React, React Native, or Expo. See
[docs/architecture.md](docs/architecture.md).

## Architecture in brief

```text
apps/mobile ──► services (view models) ──► finance-db ─┐
                                       ├─► finance-import ─┼─► finance-core ──► finance-models
                                       └──────────────────┘   (pure math)      (types + Zod)
```

- Shared packages are plain TypeScript consumed **as source** (`main: ./src/index.ts`); Metro and
  Vitest compile them directly, so there is no build step.
- ESLint blocks `react`, `react-native`, and `expo*` imports inside `packages/**`, so the finance
  engine stays reusable by the future desktop app, CLIs, and tests.
- Money is always an integer number of minor units (`amountMinor`). Floating point appears only at
  the display boundary (`formatMoney`). See [ADR 0003](docs/decisions/0003-integer-minor-units.md).
- Transaction amounts are signed: **positive = inflow, negative = outflow**. Transfers between the
  user's own accounts (`transferGroupId !== null`) are neither income nor spending.
- Storage is SQLCipher-encrypted SQLite. The app fails closed if encryption is unavailable. See
  [ADR 0006](docs/decisions/0006-encrypted-local-database.md) and [docs/privacy.md](docs/privacy.md).

## Current limitations

- **Expo Go is not supported** for real data (no SQLCipher). Use a development build.
- Encryption was verified manually on an iOS simulator. Android and physical devices have not
  been verified yet, and there is no automated on-device test.
- On the simulator, only app launch and the Home screen were checked. The other screens have
  **not** been exercised by hand or by UI tests yet; their logic is covered by unit tests. Use
  [docs/manual-test-checklist.md](docs/manual-test-checklist.md) to walk through them.
- Plans are estimates from a typical month (up to three completed months, with occasional costs
  spread over up to 12). They don't model bill timing or variable income.
- Mobile **component** tests (jest-expo + React Native Testing Library) are not set up yet.
- Dates are typed as `YYYY-MM-DD` with Today/Yesterday shortcuts. There is no native date picker.
- Transfers can be created and deleted but not edited. No automatic transfer detection across
  imported accounts. No bulk re-categorization UI yet (the repository supports it).
- No multi-currency conversion. Home summarizes the most common account currency and notes any
  excluded transactions.
- No data export or backup. Losing the device or its keychain means losing the data, by design.
- Bank sync works only with the connector's mock bank. Sandbox and real banks need Plaid keys and
  the Plaid Link SDK, which is not integrated yet. Phone ↔ connector traffic is plain HTTP on
  your local network: add TLS before syncing real accounts. Sync is manual.
- Recurring detection supports weekly, biweekly, monthly, quarterly, and yearly patterns. Other
  schedules (for example semi-annual) are not detected.
- AI is not implemented.
- Light theme only. Locale formatting is fixed to `en-US`.
- `npm audit` reports moderate advisories in `minimatch`, pulled in by Expo CLI tooling
  (`@expo/fingerprint`). That is development tooling and is not shipped in the app bundle.
  `npm audit fix --force` is not recommended because it would downgrade Expo packages.

## Documentation

- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)
- [Privacy model](docs/privacy.md)
- [Decision records](docs/decisions/)

## License

MIT. See [LICENSE](LICENSE).
