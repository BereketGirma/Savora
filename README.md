# Savora

Savora is a privacy-first, local-first personal finance planner for iOS and Android (desktop later).
Its goal is to turn transaction data into **actionable, explainable savings plans**: how much you
can realistically save, which expenses are flexible, and whether a goal is achievable. It does more
than show where money went.

- **Your data stays on your device.** No cloud backend, no analytics, no hosted AI.
- **Deterministic math.** Every figure comes from tested TypeScript functions using integer minor
  units (cents), never from an LLM.
- **Works offline.** Internet access is never required for core features.

> **Status: Phase 1 (mobile foundation).** The app has navigation, a theme, shared data models, and
> a dashboard that can be previewed with clearly labeled **demo data**. It does **not** yet store
> real financial data, encrypt anything, import CSVs, connect to banks, or include AI. See
> [Current limitations](#current-limitations) and [docs/roadmap.md](docs/roadmap.md).

## Requirements

| Tool                | Version                                                |
| ------------------- | ------------------------------------------------------ |
| Node.js             | 22 LTS or newer (`.nvmrc` pins 22)                     |
| npm                 | 10+ (ships with Node 22)                               |
| Device or simulator | Expo Go (SDK 58), or Xcode / Android Studio simulators |

The Phase 1 app uses only modules bundled in Expo Go, so no native build is needed yet. Phase 2
(SQLCipher) will require an [Expo development build](https://docs.expo.dev/develop/development-builds/introduction/).

## Getting started

```bash
npm install          # installs every workspace from the repo root
npm run mobile       # starts the Expo dev server for apps/mobile
```

Then press `i` (iOS simulator) or `a` (Android emulator), or scan the QR code with Expo Go.
On the Home tab, tap **Preview with demo data** to see the dashboard.

## Commands

Run everything from the repository root.

| Command                | What it does                                                    |
| ---------------------- | --------------------------------------------------------------- |
| `npm run mobile`       | Start the Expo dev server                                       |
| `npm run typecheck`    | Strict `tsc --noEmit` in every workspace                        |
| `npm run lint`         | ESLint (Expo config + project rules) across the monorepo        |
| `npm run lint:fix`     | ESLint with autofix                                             |
| `npm run format`       | Prettier write                                                  |
| `npm run format:check` | Prettier check                                                  |
| `npm test`             | Vitest unit tests (shared packages + mobile services)           |
| `npm run validate`     | typecheck → lint → format check → tests (run before committing) |

Mobile-only, from `apps/mobile`: `npx expo-doctor` (dependency health) and
`npx expo install <pkg>` (**always** use this to add Expo/RN packages so versions match the SDK).

## Repository layout

```text
savora/
├── apps/
│   ├── mobile/                 Expo + Expo Router app (iOS/Android)
│   │   ├── app/                Routes only: _layout.tsx and (tabs)/{index,activity,goals,advisor,settings}
│   │   ├── components/         Reusable, typed UI components (PascalCase files)
│   │   ├── services/           Pure, UI-free view-model logic (unit tested with Vitest)
│   │   ├── demo/               Isolated, fictional demo dataset — never persisted
│   │   ├── theme/              Color, spacing, radius, and typography tokens
│   │   └── assets/
│   └── desktop/README.md       Future Electron app (not started)
├── packages/
│   ├── finance-models/         Zod schemas + inferred types for all entities (no React/RN)
│   └── finance-core/           Deterministic money & cash-flow calculations (no React/RN)
├── docs/
│   ├── architecture.md
│   ├── roadmap.md
│   ├── privacy.md
│   └── decisions/              Architecture decision records (ADRs)
├── CLAUDE.md                   Context and rules for AI coding sessions
├── eslint.config.mjs · vitest.config.mts · tsconfig.base.json · .prettierrc.json
└── package.json                npm workspaces root
```

`packages/finance-db` and `services/bank-connector` are deliberately **not** created yet; they
arrive in Phases 2 and 4. See [docs/architecture.md](docs/architecture.md).

## Architecture in brief

```text
apps/mobile (UI) ──► apps/mobile/services (view models) ──► @savora/finance-core ──► @savora/finance-models
                                                                (pure math)              (types + Zod)
```

- Shared packages are plain TypeScript consumed **as source** (`main: ./src/index.ts`); Metro and
  Vitest compile them directly, so there is no build step.
- ESLint blocks `react`, `react-native`, and `expo*` imports inside `packages/**`, so the finance
  engine stays reusable by the future desktop app, CLIs, and tests.
- Money is always an integer number of minor units (`amountMinor`). Floating point appears only at
  the display boundary (`formatMoney`). See [ADR 0003](docs/decisions/0003-integer-minor-units.md).
- Transaction amounts are signed: **positive = inflow, negative = outflow**. Transfers between the
  user's own accounts (`transferGroupId !== null`) are neither income nor spending.

## Current limitations

- **No persistence.** Nothing is stored. There is no database yet, and no encryption (planned for
  Phase 2; see [docs/privacy.md](docs/privacy.md)). Savora does **not** currently claim any data is
  encrypted.
- The Home dashboard shows only opt-in demo data, always under a "DEMO DATA" banner. Activity,
  Goals, and Advisor show honest empty states.
- No CSV import, bank connections, recurring-payment detection, optimization engine, or AI.
- Light theme only. Locale formatting is fixed to `en-US` for now.
- Mobile **component** tests are not set up yet (only pure services are tested). Adding
  `jest-expo` + React Native Testing Library is a Phase 2 task.
- `npm audit` reports moderate advisories in `minimatch`, pulled in by Expo CLI tooling
  (`@expo/fingerprint`). That is development tooling and is not shipped in the app bundle. It
  will be resolved by an Expo patch release; `npm audit fix --force` is not recommended because
  it would downgrade Expo packages.

## Documentation

- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)
- [Privacy model](docs/privacy.md)
- [Decision records](docs/decisions/)

## License

MIT. See [LICENSE](LICENSE).
