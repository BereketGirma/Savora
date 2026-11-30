import type { MinorUnits, SavingsGoal } from '@savora/finance-models';
import { addMinor } from './money';

export interface GoalProgress {
  savedMinor: MinorUnits;
  targetMinor: MinorUnits;
  /** Amount still needed; 0 once the target is reached. */
  remainingMinor: MinorUnits;
  /** Completion ratio clamped to [0, 1]. Display-only. */
  ratio: number;
  isComplete: boolean;
}

export function goalProgress(
  goal: Pick<SavingsGoal, 'targetAmountMinor' | 'currentAmountMinor'>,
): GoalProgress {
  const { targetAmountMinor: targetMinor, currentAmountMinor: savedMinor } = goal;
  if (targetMinor <= 0) {
    throw new RangeError('Goal target must be positive');
  }
  const remainingMinor = Math.max(0, addMinor(targetMinor, -savedMinor));
  return {
    savedMinor,
    targetMinor,
    remainingMinor,
    ratio: Math.min(1, Math.max(0, savedMinor / targetMinor)),
    isComplete: remainingMinor === 0,
  };
}
