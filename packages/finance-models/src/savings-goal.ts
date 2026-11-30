import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  NonNegativeMinorUnitsSchema,
  PositiveMinorUnitsSchema,
} from './primitives';

export const GoalPrioritySchema = z.enum(['high', 'medium', 'low']);
export type GoalPriority = z.infer<typeof GoalPrioritySchema>;

export const SavingsGoalSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(100),
  targetAmountMinor: PositiveMinorUnitsSchema,
  /** Amount already saved toward this goal. May exceed the target once the goal is reached. */
  currentAmountMinor: NonNegativeMinorUnitsSchema,
  currency: CurrencyCodeSchema,
  /** Optional target date. Projected completion is derived, never stored. */
  deadline: IsoDateSchema.nullable(),
  priority: GoalPrioritySchema,
  /** Planned monthly contribution chosen by the user, if any. */
  monthlyContributionMinor: NonNegativeMinorUnitsSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type SavingsGoal = z.infer<typeof SavingsGoalSchema>;
