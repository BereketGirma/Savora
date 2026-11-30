import type { MinorUnits } from '@savora/finance-models';
import type { CategorySpending } from './cash-flow';

export interface PlannedSpend {
  categoryId: string;
  /** Monthly spending the chosen plan suggests for this category. */
  proposedMinor: MinorUnits;
}

export type AdherenceStatus =
  /** Spent more than the plan's monthly amount. */
  | 'over'
  /** Month in progress and spending is ahead of an even pace through the month. */
  | 'ahead_of_pace'
  /** Within the plan (so far, if the month is in progress). */
  | 'within';

export interface AdherenceRow {
  categoryId: string;
  plannedMinor: MinorUnits;
  spentMinor: MinorUnits;
  /** `plannedMinor - spentMinor`; negative when over. */
  remainingMinor: MinorUnits;
  status: AdherenceStatus;
}

export interface AdherenceReport {
  rows: AdherenceRow[];
  withinCount: number;
  overCount: number;
}

/**
 * Compares actual spending in a month with a saved plan, category by category. Only actual
 * transactions are counted; nothing here implies savings have been achieved.
 *
 * `elapsedShare` is how much of the month has passed (0–1). Pass 1 for a finished month. For a
 * month in progress, a category is "ahead of pace" when spending so far exceeds that share of
 * the planned amount (an even-spending assumption, so it is a hint, not a verdict).
 */
export function trackAdherence(
  planned: readonly PlannedSpend[],
  monthSpending: readonly CategorySpending[],
  elapsedShare: number,
): AdherenceReport {
  const share = Math.min(1, Math.max(0, elapsedShare));
  const rows = planned
    .map((plan): AdherenceRow => {
      const spentMinor = Math.max(
        0,
        monthSpending.find((s) => s.categoryId === plan.categoryId)?.spentMinor ?? 0,
      );
      const remainingMinor = plan.proposedMinor - spentMinor;
      let status: AdherenceStatus = 'within';
      if (spentMinor > plan.proposedMinor) status = 'over';
      else if (share < 1 && spentMinor > plan.proposedMinor * share) status = 'ahead_of_pace';
      return {
        categoryId: plan.categoryId,
        plannedMinor: plan.proposedMinor,
        spentMinor,
        remainingMinor,
        status,
      };
    })
    .sort(
      (a, b) => a.remainingMinor - b.remainingMinor || a.categoryId.localeCompare(b.categoryId),
    );
  return {
    rows,
    withinCount: rows.filter((r) => r.status !== 'over').length,
    overCount: rows.filter((r) => r.status === 'over').length,
  };
}
