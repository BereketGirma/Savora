import { describe, expect, it } from 'vitest';
import { goalProgress } from './goal-progress';

describe('goalProgress', () => {
  it('computes remaining amount and ratio', () => {
    expect(goalProgress({ targetAmountMinor: 500_000, currentAmountMinor: 100_000 })).toEqual({
      savedMinor: 100_000,
      targetMinor: 500_000,
      remainingMinor: 400_000,
      ratio: 0.2,
      isComplete: false,
    });
  });

  it('clamps when the goal is exceeded', () => {
    const progress = goalProgress({ targetAmountMinor: 1_000, currentAmountMinor: 1_500 });
    expect(progress.remainingMinor).toBe(0);
    expect(progress.ratio).toBe(1);
    expect(progress.isComplete).toBe(true);
  });

  it('rejects a non-positive target', () => {
    expect(() => goalProgress({ targetAmountMinor: 0, currentAmountMinor: 0 })).toThrow(RangeError);
  });
});
