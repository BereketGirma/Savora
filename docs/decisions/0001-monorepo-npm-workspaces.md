# 0001: npm workspaces monorepo

- **Status:** Accepted (2026-11-30)

## Context

Savora needs shared TypeScript packages used by a mobile app now and a desktop app later. Only npm
(and Bun) were available in the development environment; pnpm and Yarn were not installed.

## Decision

Use **npm workspaces** (`apps/*`, `packages/*`). Shared packages are consumed as TypeScript
source, with no build step. Expo SDK 58's Metro config handles monorepos automatically. React is
pinned through root `overrides` to the version Expo expects, so there is never a duplicate React
install (`npx expo-doctor` checks this).

## Consequences

- No extra tooling to install. The hoisted `node_modules` works with React Native native builds.
- Hoisting can hide undeclared dependencies, so each package must still declare what it imports.
- Turborepo or Nx can be added later if build orchestration becomes necessary. That is not needed
  now.
