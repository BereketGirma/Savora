import type { GoalStatus, PlanStrategy } from '@savora/finance-core';
import type { GoalPriority } from '@savora/finance-models';

export const STRATEGY_LABELS: Record<PlanStrategy, string> = {
  comfort_first: 'Comfort first',
  balanced: 'Balanced',
  fastest: 'Fastest',
  custom: 'Custom',
};

export const STRATEGY_DESCRIPTIONS: Record<PlanStrategy, string> = {
  comfort_first:
    'Smaller cuts (up to 30% per category), avoiding categories you marked hard to cut.',
  balanced: 'Cuts only what is needed (up to 50% per category), spread by how easy each is to cut.',
  fastest: 'Every allowed cut, to reach the goal as soon as possible.',
  custom: 'Choose which categories are off-limits and how deep cuts may go.',
};

export const STATUS_LABELS: Record<GoalStatus, string> = {
  complete: 'Reached',
  on_track: 'On track',
  needs_changes: 'Needs changes',
  out_of_reach: 'Out of reach',
  no_surplus: 'No surplus',
};

export const PRIORITY_LABELS: Record<GoalPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

/** Disruption-weight presets shown to users instead of raw 0–10 numbers. */
export const FLEXIBILITY_PRESETS = [
  { value: '2', label: 'Easy to cut', weight: 2 },
  { value: '5', label: 'Some effort', weight: 5 },
  { value: '8', label: 'Hard to cut', weight: 8 },
] as const;

/** Nearest preset for a stored weight, so older or custom values still display sensibly. */
export function nearestFlexibilityPreset(weight: number): (typeof FLEXIBILITY_PRESETS)[number] {
  return FLEXIBILITY_PRESETS.reduce((best, preset) =>
    Math.abs(preset.weight - weight) < Math.abs(best.weight - weight) ? preset : best,
  );
}
