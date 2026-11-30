# 0005: Deterministic calculations; AI only explains

- **Status:** Accepted (2026-11-30)

## Context

LLMs can produce plausible but wrong arithmetic. Financial advice built on incorrect numbers is
harmful, and sending financial data to hosted models violates Savora's privacy model.

## Decision

- All figures (totals, projections, optimizer results, feasibility) come from tested
  `finance-core` functions.
- Any future AI is **on-device only** (llama.cpp-compatible) and optional. It reads results
  through a controlled, read-only tool interface and explains them. It never writes records,
  budgets, or goals, and its numeric claims are checked against engine output.
- Phase 1 ships **no** AI functionality and no placeholder chat. The Advisor tab shows an honest
  "not available yet" state.

## Consequences

AI quality can improve independently without risking calculation correctness. Adding AI requires
privacy tests (no network) and accuracy tests (Phase 5).
