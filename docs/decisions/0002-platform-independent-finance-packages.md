# 0002: Platform-independent finance packages

- **Status:** Accepted (2026-11-30)

## Context

The calculation engine must be reused by mobile, desktop (Electron), CLI tools, and tests. It must
also be independently testable to support explainable, trustworthy figures.

## Decision

- `@savora/finance-models`: Zod schemas and inferred types. Its only dependency is `zod`.
- `@savora/finance-core`: pure functions over those types. No I/O, no React, React Native, or Expo.
- ESLint `no-restricted-imports` in `packages/**` blocks `react`, `react-native`, `expo`, `expo-*`,
  and `@expo/*`.
- Mobile view-model logic lives in `apps/mobile/services` as plain TypeScript so it can also be
  tested in Node.

## Consequences

Business logic is tested with fast Node-based Vitest runs. UI code stays thin. Persistence
(`finance-db`, Phase 2) will be a separate package so that `finance-core` stays pure.
