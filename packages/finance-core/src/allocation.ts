import type { GoalPriority, IsoDate, MinorUnits } from '@savora/finance-models';

export interface GoalDemand {
  id: string;
  priority: GoalPriority;
  deadline: IsoDate | null;
  /** Monthly amount this goal needs (see `GoalPlan.targetMonthlyMinor`). */
  neededMonthlyMinor: MinorUnits;
}

export interface GoalAllocation {
  id: string;
  /** Surplus available after all higher-ranked goals took what they need. */
  availableBeforeMinor: MinorUnits;
  allocatedMinor: MinorUnits;
  fullyFunded: boolean;
}

const PRIORITY_RANK: Record<GoalPriority, number> = { high: 0, medium: 1, low: 2 };

/** Funding order: priority, then earliest deadline (none last), then id for determinism. */
export function compareGoalDemand(a: GoalDemand, b: GoalDemand): number {
  return (
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    (a.deadline ?? '9999-12-31').localeCompare(b.deadline ?? '9999-12-31') ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Shares one monthly surplus across several goals in funding order. Each goal receives what it
 * needs while surplus remains; later goals see only what is left.
 */
export function allocateSurplus(
  surplusMinor: MinorUnits,
  goals: readonly GoalDemand[],
): { allocations: GoalAllocation[]; unallocatedMinor: MinorUnits } {
  let available = Math.max(0, surplusMinor);
  const allocations = [...goals].sort(compareGoalDemand).map((goal) => {
    const needed = Math.max(0, goal.neededMonthlyMinor);
    const allocatedMinor = Math.min(available, needed);
    const allocation = {
      id: goal.id,
      availableBeforeMinor: available,
      allocatedMinor,
      fullyFunded: allocatedMinor >= needed,
    };
    available -= allocatedMinor;
    return allocation;
  });
  return { allocations, unallocatedMinor: available };
}
