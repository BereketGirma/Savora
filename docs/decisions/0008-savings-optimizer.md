# 0008: Deterministic savings optimizer

- **Status:** Accepted (2026-11-30)

## Context

Savora must suggest realistic spending changes that reach a savings target, explain them, and
admit when a target is out of reach. Suggestions must be reproducible, auditable, and never come
from an LLM. Cutting whole categories to zero or touching essentials would be unrealistic.

## Decision

**Baseline.** Plans start from a _typical month_: average income, expenses, and per-category net
spend over up to three recent **completed** months (`selectBaselineMonths`, `computeBaseline`).
The current month is used only when it is the only data, and is then labeled as partial.
Uncategorized spending counts toward expenses but is never proposed for cuts. What-if scenarios
(`applyWhatIf`) adjust a copy of the baseline and never touch stored data.

**Floors.** Each spending category gets a floor (`categoryFloor`):

| Category                    | Floor                                             |
| --------------------------- | ------------------------------------------------- |
| Protected (custom strategy) | current spend: no cut                             |
| Essential, no minimum set   | current spend: no cut                             |
| Otherwise                   | `max(minimum spend, current − maxCut% × current)` |

Setting a minimum lets an essential category (for example groceries) be trimmed, but never below
that minimum, and never by more than the strategy's cut limit.

**Optimization.** With cap `u_i = current − floor` and disruption weight `w_i` (0–10):

- `fastest`: every category to its floor (maximum monthly savings, earliest completion).
- `balanced` (p = 1, 50% cap), `comfort_first` (p = 2, 30% cap), and `custom` (p = 1,
  user-chosen cap and protections) solve

  minimize Σ w_iᵖ · r_i² / c_i subject to Σ r_i = R, 0 ≤ r_i ≤ u_i

  The quadratic spreads cuts instead of zeroing one category. Dividing by `c_i` scales cuts to
  category size. KKT gives `r_i = min(u_i, μ · c_i / w_iᵖ)`, solved exactly by sweeping the
  breakpoints (water-filling). Zero-weight categories are cut first.

- Results are rounded to whole minor units with the largest-remainder method, so reductions sum
  to exactly `R`, with ties broken by category id. Property tests on 500 seeded random budgets
  check exact totals, respected floors, and KKT optimality within one minor unit.

**Goals.** `planGoal` derives the monthly target from the deadline
(`ceil(remaining / contributions)`, so the goal is actually met), from a chosen contribution, or
from the surplus. It then computes the required reduction, status, projected completion, and,
when out of reach, alternatives: a later deadline, a lower achievable target, or the extra income
needed. Several goals share one surplus in priority order (`allocateSurplus`), and each goal is
planned against what remains for it.

**Explanations.** `explainGoalPlan` turns a plan into sentences built only from its numbers, and
words them as estimates and suggestions.

## Consequences

- Plans are stable and testable. The same inputs always produce the same suggestions.
- The model is simple and explainable, but it ignores timing (bill dates), irregular expenses,
  and income variability. These are candidates for later refinement.
- Disruption weights are coarse presets ("easy / some effort / hard to cut"). Users can tune
  them per category.
- Plans are computed on demand and not stored. `SavingsScenario` / `ScenarioAdjustment` remain
  available for saving chosen plans later.
