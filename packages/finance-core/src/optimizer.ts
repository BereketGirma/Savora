import type { MinorUnits } from '@savora/finance-models';
import { assertMinorUnits } from './money';

/**
 * Savings optimizer: decides how much to reduce each spending category so that a required
 * monthly reduction is met with the least disruption.
 *
 * Model (all amounts are monthly, in minor units):
 *   current c_i    average spend in category i
 *   floor   f_i    lowest acceptable spend (see `categoryFloor`)
 *   cap     u_i =  c_i - f_i, the most category i may be reduced
 *   weight  w_i    disruption weight 0–10 (higher = more painful to cut)
 *
 * - `fastest` cuts every category to its floor (maximum monthly savings).
 * - `balanced` / `comfort_first` / `custom` solve
 *       minimize  Σ w_i^p · r_i² / c_i   subject to  Σ r_i = R,  0 ≤ r_i ≤ u_i
 *   The quadratic term spreads cuts across categories instead of zeroing one, dividing by c_i
 *   makes cuts proportional to category size, and the power p (1 balanced, 2 comfort-first)
 *   controls how strongly painful categories are avoided. The KKT conditions give
 *   r_i = min(u_i, μ · c_i / w_i^p) for a single multiplier μ, found exactly by sweeping the
 *   breakpoints ("water filling"). Zero-weight categories are free to cut and are used first.
 *
 * The result is rounded to whole minor units with the largest-remainder method, so reductions
 * sum to exactly R. Everything is deterministic: ties are broken by category id.
 */

export type PlanStrategy = 'fastest' | 'balanced' | 'comfort_first' | 'custom';

export interface CategoryFlexibility {
  categoryId: string;
  /** Current average monthly spend. */
  currentMinor: MinorUnits;
  isEssential: boolean;
  /** User-defined floor; also unlocks reductions for essential categories down to this level. */
  minimumSpendMinor: MinorUnits | null;
  disruptionWeight: number;
}

export interface StrategySettings {
  /** Largest share of a category's spend that may be cut, in whole percent (0–100). */
  maxCutPercent: number;
  /** Exponent on the disruption weight; higher protects painful categories more. */
  weightPower: number;
  /** `maximum` cuts everything to the floor; `minimum` cuts only what is required. */
  mode: 'maximum' | 'minimum';
}

export const STRATEGY_SETTINGS: Readonly<
  Record<Exclude<PlanStrategy, 'custom'>, StrategySettings>
> = {
  fastest: { maxCutPercent: 50, weightPower: 1, mode: 'maximum' },
  balanced: { maxCutPercent: 50, weightPower: 1, mode: 'minimum' },
  comfort_first: { maxCutPercent: 30, weightPower: 2, mode: 'minimum' },
};

export interface CustomRules {
  /** Categories the user does not want touched. */
  protectedCategoryIds?: readonly string[];
  /** Overrides the 50% default cap on cuts per category. */
  maxCutPercent?: number;
}

export type FloorReason = 'essential' | 'protected' | 'minimum_spend' | 'max_cut';

export interface PlannedAdjustment {
  categoryId: string;
  currentMinor: MinorUnits;
  floorMinor: MinorUnits;
  proposedMinor: MinorUnits;
  reductionMinor: MinorUnits;
  /** Which rule sets the floor, for explanations. */
  floorReason: FloorReason;
}

export interface SavingsPlan {
  strategy: PlanStrategy;
  requiredReductionMinor: MinorUnits;
  totalReductionMinor: MinorUnits;
  /** Largest reduction any plan with these floors could achieve. */
  maxPossibleReductionMinor: MinorUnits;
  feasible: boolean;
  /** Every category considered, largest reduction first. */
  adjustments: PlannedAdjustment[];
  /**
   * Σ w_i · (r_i / c_i): weighted share of spending cut. A relative, display-only measure for
   * comparing plans; lower is gentler.
   */
  disruptionScore: number;
}

export function strategySettings(
  strategy: PlanStrategy,
  custom: CustomRules = {},
): StrategySettings {
  if (strategy !== 'custom') return STRATEGY_SETTINGS[strategy];
  return {
    ...STRATEGY_SETTINGS.balanced,
    maxCutPercent: custom.maxCutPercent ?? STRATEGY_SETTINGS.balanced.maxCutPercent,
  };
}

/** Lowest acceptable monthly spend for a category under the given cut limit. */
export function categoryFloor(
  category: CategoryFlexibility,
  maxCutPercent: number,
  isProtected: boolean,
): { floorMinor: MinorUnits; floorReason: FloorReason } {
  const current = category.currentMinor;
  if (isProtected) return { floorMinor: current, floorReason: 'protected' };
  if (category.isEssential && category.minimumSpendMinor === null) {
    return { floorMinor: current, floorReason: 'essential' };
  }
  const percent = Math.min(100, Math.max(0, Math.trunc(maxCutPercent)));
  const capFloor = current - Math.floor((current * percent) / 100);
  const minimum = category.minimumSpendMinor ?? 0;
  return minimum >= capFloor
    ? { floorMinor: Math.min(current, minimum), floorReason: 'minimum_spend' }
    : { floorMinor: capFloor, floorReason: 'max_cut' };
}

/** Splits `total` across items in proportion to `shares` (all ≤ caps), exact to the unit. */
function largestRemainder(
  ids: readonly string[],
  ideal: readonly number[],
  caps: readonly number[],
  total: number,
): number[] {
  const floors = ideal.map((value, i) => Math.min(caps[i]!, Math.floor(value)));
  let remaining = total - floors.reduce((sum, v) => sum + v, 0);
  const order = ideal
    .map((value, i) => ({ i, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || ids[a.i]!.localeCompare(ids[b.i]!));
  // Usually one pass suffices; loop to stay exact if floating error left extra units.
  while (remaining > 0) {
    let progressed = false;
    for (const { i } of order) {
      if (remaining === 0) break;
      if (floors[i]! < caps[i]!) {
        floors[i]! += 1;
        remaining -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  return floors;
}

/** Water-filling solution of the weighted quadratic program described above. */
function minimumDisruption(
  items: readonly { id: string; current: number; cap: number; weight: number }[],
  required: number,
  weightPower: number,
): number[] {
  const result = items.map(() => 0);
  let remaining = required;
  if (remaining <= 0) return result;

  // 1. Free cuts (weight 0) first, shared in proportion to their caps if they cover everything.
  const free = items.map((item, i) => ({ item, i })).filter(({ item }) => item.weight === 0);
  const freeCapacity = free.reduce((sum, { item }) => sum + item.cap, 0);
  if (freeCapacity >= remaining) {
    const shares = largestRemainder(
      free.map(({ item }) => item.id),
      free.map(({ item }) => (item.cap * remaining) / freeCapacity),
      free.map(({ item }) => item.cap),
      remaining,
    );
    free.forEach(({ i }, k) => (result[i] = shares[k]!));
    return result;
  }
  free.forEach(({ item, i }) => (result[i] = item.cap));
  remaining -= freeCapacity;

  // 2. Weighted categories: r_i = min(cap_i, μ·s_i) with slope s_i = c_i / w_i^p.
  const weighted = items
    .map((item, i) => ({ item, i, slope: item.current / item.weight ** weightPower }))
    .filter(({ item }) => item.weight > 0);
  const breakpoints = weighted
    .map((entry) => ({ ...entry, at: entry.item.cap / entry.slope }))
    .sort((a, b) => a.at - b.at || a.item.id.localeCompare(b.item.id));

  // Sweep breakpoints: below μ = at_k, categories before k are capped and the rest are linear.
  let cappedSum = 0;
  let slopeSum = breakpoints.reduce((sum, b) => sum + b.slope, 0);
  let mu = 0;
  for (const point of breakpoints) {
    if (cappedSum + slopeSum * point.at >= remaining) {
      mu = (remaining - cappedSum) / slopeSum;
      break;
    }
    cappedSum += point.item.cap;
    slopeSum -= point.slope;
    mu = point.at;
  }

  const ideal = weighted.map(({ item, slope }) => Math.min(item.cap, mu * slope));
  const rounded = largestRemainder(
    weighted.map(({ item }) => item.id),
    ideal,
    weighted.map(({ item }) => item.cap),
    remaining,
  );
  weighted.forEach(({ i }, k) => (result[i] = rounded[k]!));
  return result;
}

export interface PlanInput {
  strategy: PlanStrategy;
  categories: readonly CategoryFlexibility[];
  /** How much monthly spending must fall. Zero or negative means no cuts are needed. */
  requiredReductionMinor: MinorUnits;
  custom?: CustomRules;
}

export function optimizeSavings({
  strategy,
  categories,
  requiredReductionMinor,
  custom = {},
}: PlanInput): SavingsPlan {
  assertMinorUnits(requiredReductionMinor);
  const settings = strategySettings(strategy, custom);
  const protectedIds = new Set(strategy === 'custom' ? (custom.protectedCategoryIds ?? []) : []);

  const items = [...categories]
    .filter((c) => c.currentMinor > 0)
    .sort((a, b) => a.categoryId.localeCompare(b.categoryId))
    .map((category) => {
      assertMinorUnits(category.currentMinor);
      const { floorMinor, floorReason } = categoryFloor(
        category,
        settings.maxCutPercent,
        protectedIds.has(category.categoryId),
      );
      return {
        id: category.categoryId,
        current: category.currentMinor,
        cap: category.currentMinor - floorMinor,
        weight: Math.min(10, Math.max(0, category.disruptionWeight)),
        floorMinor,
        floorReason,
      };
    });

  const maxPossibleReductionMinor = items.reduce((sum, item) => sum + item.cap, 0);
  const required = Math.max(0, requiredReductionMinor);
  const target =
    settings.mode === 'maximum'
      ? maxPossibleReductionMinor
      : Math.min(required, maxPossibleReductionMinor);
  const reductions =
    settings.mode === 'maximum' || target === maxPossibleReductionMinor
      ? items.map((item) => item.cap)
      : minimumDisruption(items, target, settings.weightPower);

  const adjustments: PlannedAdjustment[] = items
    .map((item, i) => ({
      categoryId: item.id,
      currentMinor: item.current,
      floorMinor: item.floorMinor,
      proposedMinor: item.current - reductions[i]!,
      reductionMinor: reductions[i]!,
      floorReason: item.floorReason,
    }))
    .sort(
      (a, b) => b.reductionMinor - a.reductionMinor || a.categoryId.localeCompare(b.categoryId),
    );

  const totalReductionMinor = reductions.reduce((sum, r) => sum + r, 0);
  const disruptionScore = items.reduce(
    (sum, item, i) => sum + (item.weight * reductions[i]!) / item.current,
    0,
  );

  return {
    strategy,
    requiredReductionMinor: required,
    totalReductionMinor,
    maxPossibleReductionMinor,
    feasible: totalReductionMinor >= required,
    adjustments,
    disruptionScore: Math.round(disruptionScore * 100) / 100,
  };
}
