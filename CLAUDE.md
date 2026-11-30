# Savora: context for Claude Code

Privacy-first, local-first personal finance planner. Expo SDK 58 / React Native 0.88 / TypeScript 6,
npm workspaces monorepo. Current phase: **Phase 1 complete** (see `docs/roadmap.md`). Do not
implement later phases unless asked.

## Commands (run from repo root)

- `npm run validate`: typecheck + lint + format check + tests. **Run before declaring work done.**
- `npm test` (Vitest) · `npm run typecheck` · `npm run lint` · `npm run format`
- `npm run mobile`: Expo dev server
- Add Expo/RN deps with `npx expo install <pkg>` from `apps/mobile` (never plain `npm install`),
  then `npx expo-doctor`.

## Layout

- `packages/finance-models`: Zod schemas + `z.infer` types. Single source of truth for entities.
- `packages/finance-core`: pure, deterministic financial math. Every function needs unit tests.
- `apps/mobile/app/`: Expo Router routes only. Tabs: `index` (Home), `activity`, `goals`,
  `advisor`, `settings`. Use `Tabs` from `expo-router/js-tabs` (the root export is deprecated).
- `apps/mobile/services/`: UI-free view-model logic, tested with Vitest. Use relative imports
  here (no `@/` alias) so Vitest can resolve them.
- `apps/mobile/components/`: PascalCase component files. `apps/mobile/theme/`: tokens.
- `apps/mobile/demo/`: fictional demo data. **Never persist it or mix it with real data.**

## Non-negotiable rules

1. **Privacy.** No hosted AI (OpenAI/Anthropic/Gemini, etc.), analytics, telemetry, crash
   reporters, or ad SDKs. Financial data never leaves the device except through a future,
   explicitly user-authorized bank connector. Any new network call must be documented in
   `docs/privacy.md`.
2. **No secrets in the app or repo.** Plaid secrets live only server-side (Phase 4). Encryption
   keys go in `expo-secure-store`. Never hardcode keys.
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
