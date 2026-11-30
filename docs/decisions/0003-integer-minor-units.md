# 0003: Money as integer minor units

- **Status:** Accepted (2026-11-30)

## Context

Binary floating point cannot represent most decimal fractions (`0.1 + 0.2 !== 0.3`). Totals,
projections, and optimizer results must be exact and reproducible.

## Decision

- Every monetary value is a **safe integer of minor units** (cents for USD, yen for JPY, fils for
  BHD), with a `Minor` suffix: `amountMinor`, `targetAmountMinor`.
- Schemas enforce `z.int()` (a safe integer). `finance-core` arithmetic goes through
  `addMinor`/`sumMinor`, which throw on non-integers and on overflow instead of losing precision.
- Each amount carries a `currency`. Combining different currencies throws `CurrencyMismatchError`.
  Conversion will be explicit if it is ever added.
- Conversion to a fractional major-unit number happens only in `formatMoney`, for display.
  Minor-unit digits come from `Intl` (ISO 4217).
- Ratios such as savings rate and goal progress are display-only floats and are never fed back
  into money math.
- Signed transaction amounts: positive = inflow, negative = outflow.

## Consequences

Exact totals; easy SQLite storage (`INTEGER`); no decimal library needed for the current scope.
Division (such as splitting a goal across months) will need explicit, tested rounding rules in
Phase 3.
