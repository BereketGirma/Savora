# 0004: StyleSheet + theme tokens instead of NativeWind

- **Status:** Accepted (2026-11-30)

## Context

The brief suggested NativeWind "or an equivalent maintainable approach". NativeWind adds a Babel
and Metro transform, a Tailwind config, and a dependency whose support tends to lag new React
Native and Expo SDK releases (this project uses Expo SDK 58 / RN 0.88).

## Decision

Use React Native `StyleSheet` with typed tokens in `apps/mobile/theme` (`colors`, `spacing`,
`radii`, `typography`). Components reference **semantic** tokens (`colors.accent`,
`colors.textSecondary`), never raw hex values. Text goes through `AppText`, and money goes
through `MoneyText`.

## Consequences

- Zero extra build configuration, and fully typed styles.
- A dark theme can be added by providing a second token map, with no component rewrites.
- Revisit NativeWind if utility classes would meaningfully speed up UI work later.
