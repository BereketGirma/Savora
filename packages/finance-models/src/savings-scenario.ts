import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonNegativeMinorUnitsSchema,
} from './primitives';

export const ScenarioStrategySchema = z.enum(['fastest', 'balanced', 'comfort_first', 'custom']);
export type ScenarioStrategy = z.infer<typeof ScenarioStrategySchema>;

/**
 * A hypothetical plan. Scenarios never modify real transactions, budgets, or goals;
 * the UI must present them as projections, not achieved savings.
 */
export const SavingsScenarioSchema = z.object({
  id: IdSchema,
  name: z.string().trim().min(1).max(100),
  goalId: IdSchema.nullable(),
  strategy: ScenarioStrategySchema,
  targetMonthlySavingsMinor: NonNegativeMinorUnitsSchema,
  currency: CurrencyCodeSchema,
  createdAt: IsoDateTimeSchema,
});
export type SavingsScenario = z.infer<typeof SavingsScenarioSchema>;

/** A proposed monthly spending level for one category within a scenario. */
export const ScenarioAdjustmentSchema = z.object({
  id: IdSchema,
  scenarioId: IdSchema,
  categoryId: IdSchema,
  currentMonthlySpendMinor: NonNegativeMinorUnitsSchema,
  proposedMonthlySpendMinor: NonNegativeMinorUnitsSchema,
});
export type ScenarioAdjustment = z.infer<typeof ScenarioAdjustmentSchema>;
