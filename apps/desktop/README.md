# Savora Desktop (planned, Phase 6)

Not started. The plan is an Electron + React application for macOS and Windows that:

- reuses `@savora/finance-models` and `@savora/finance-core` unchanged (they have no React Native
  dependencies; see `docs/decisions/0002-platform-independent-finance-packages.md`);
- stores data in a local encrypted SQLite database, following the same privacy model as mobile
  (`docs/privacy.md`);
- optionally supports user-controlled data portability between devices.

Do not add code here until Phase 6 begins.
