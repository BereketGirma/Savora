# Savora: context for Claude Code

Privacy-first, local-first personal finance planner. Expo SDK 58 / React Native 0.88 / TypeScript 6,
npm workspaces monorepo. Current phase: **Phase 4 (banking integration, mock mode)** (see
`docs/roadmap.md`). Do not implement later phases unless asked.

## Commands (run from repo root)

- `npm run validate`: typecheck + lint + format check + tests. **Run before declaring work done.**
- `npm test` (Vitest) · `npm run typecheck` · `npm run lint` · `npm run format`
- `npm run mobile:ios` / `mobile:android`: native development build + Metro. **Expo Go cannot be
  used**: SQLCipher requires a native build, and the app fails closed without it.
- `npm run mobile`: Metro only, for an already-installed development build
- Typed routes live in the generated `apps/mobile/.expo/types/router.d.ts`. After adding a route,
  run `npm run mobile` once so it regenerates; otherwise `typecheck` rejects the new path.
- Add Expo/RN deps with `npx expo install <pkg>` from `apps/mobile` (never plain `npm install`),
  then `npx expo-doctor`.

## Layout

- `packages/finance-models`: Zod schemas + `z.infer` types. Single source of truth for entities.
- `packages/finance-core`: pure, deterministic financial math. Every function needs unit tests.
  Planning lives here too (`baseline`, `optimizer`, `goal-plan`, `allocation`, `explain`; see
  ADR 0008). Use `ceilDiv`/`roundDiv` for money division. Optimizer changes must keep the
  property tests in `optimizer.test.ts` passing.
- `packages/finance-import`: CSV parse, detect, and map to drafts. Pure strings; no file I/O.
- `packages/finance-db`: migrations + repositories on the `SqlDriver` interface. Tests use
  `node:sqlite` (`src/test-utils`, never exported). **Migrations are append-only.** Never edit a
  shipped one; add a new version.
- `finance-db/src/backup.ts`: encrypted backup/restore via `sqlcipher_export` (ADR 0010). Tests
  emulate `sqlcipher_export` on `node:sqlite`; if you change its SQL, update and run
  `sh scripts/sqlcipher-backup-check/run.sh` (real SQLCipher, macOS).
- `services/bank-connector`: optional local Node server (run with `tsx`) holding the Plaid
  secret. **Stateless**: never persist tokens or transactions, and never log bodies (tests
  check this). The app↔connector contract lives in `finance-models/bank-connector-api.ts`;
  change both sides together. Plaid access tokens live only in device secure storage
  (`services/bank/secure-tokens.ts`), never in SQLite. See ADR 0009.
- `apps/mobile/app/`: Expo Router routes only. Tabs: `index` (Home), `activity`, `goals`,
  `advisor`, `settings`. Use `Tabs` from `expo-router/js-tabs` (the root export is deprecated).
- `apps/mobile/services/`: UI-free view-model logic, tested with Vitest. Use relative imports
  here (no `@/` alias) so Vitest can resolve them. `services/database/` and `read-csv-file.ts`
  wrap native modules and are not unit-tested. `*.test.ts` files are type-checked by
  `apps/mobile/tsconfig.test.json` (with Node types), not by the app's tsconfig.
- Data access in screens: `useQuery((repos) => …, [deps])` to read and `useMutation()` to write
  (it bumps the Zustand data version so queries reload). Forms: a loader component plus a form
  component that initializes `useState` from props. Don't set state from effects.
- `apps/mobile/components/`: PascalCase component files. `apps/mobile/theme/`: tokens.
- `apps/mobile/demo/`: fictional demo data. **Never persist it or mix it with real data.**

## Non-negotiable rules

1. **Privacy.** No hosted AI (OpenAI/Anthropic/Gemini, etc.), analytics, telemetry, crash
   reporters, or ad SDKs. Financial data never leaves the device except through a future,
   explicitly user-authorized bank connector. Any new network call must be documented in
   `docs/privacy.md`.
2. **No secrets in the app or repo.** Plaid secrets live only server-side (Phase 4). The database
   key lives only in `expo-secure-store`. Never log it, hardcode it, or weaken the fail-closed
   `PRAGMA cipher_version` check in `services/database/open-database.ts`.
3. **No logging of financial data.** `no-console` is an ESLint error.
4. **Money = integer minor units.** Fields end in `Minor` (`amountMinor`). Use
   `addMinor`/`sumMinor`; never do float math on money. Convert to major units only in
   `formatMoney`. Signed amounts: positive = inflow, negative = outflow.
5. **Shared packages are platform-independent.** No `react`, `react-native`, or `expo*` imports
   in `packages/**` (enforced by ESLint).
6. **Deterministic over AI.** Calculations come from tested `finance-core` functions. AI (Phase 5)
   may explain results through read-only interfaces. It must never compute authoritative figures
   or modify records.
7. **Honest UI.** Label demo data and estimates clearly. Never present hypothetical savings as
   achieved. Use empty states, not fake data. Never claim encryption or a feature works unless it
   is implemented and tested.
8. **Validate at trust boundaries.** Parse CSV/bank/user input with the Zod schemas before use.

## Conventions

- Strict TS (`strict`, `noUncheckedIndexedAccess`); `import type` for type-only imports.
- Files: PascalCase for React components, kebab-case for everything else, routes lowercase.
- Use theme tokens (`colors.accent`), never raw hex in components. Use `AppText` for text and
  `MoneyText`/`formatMoney` for amounts.
- Accessibility: roles and labels on interactive and progress elements, 44pt minimum touch
  targets, allow font scaling.
- Keep it simple. This is a personal app: no multi-tenant, billing, or cloud-first infrastructure.
- Record significant decisions as ADRs in `docs/decisions/`.
