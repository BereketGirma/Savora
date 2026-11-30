import {
  type MinorUnits,
  type SavingsScenario,
  SavingsScenarioSchema,
  type ScenarioAdjustment,
  ScenarioAdjustmentSchema,
  type ScenarioStrategy,
} from '@savora/finance-models';
import type { DbDeps, SqlDriver } from '../driver';
import { parseOrThrow, ValidationError } from '../errors';

interface ScenarioRow {
  id: string;
  name: string;
  goal_id: string | null;
  strategy: ScenarioStrategy;
  target_monthly_savings_minor: number;
  currency: string;
  created_at: string;
}

interface AdjustmentRow {
  id: string;
  scenario_id: string;
  category_id: string;
  current_monthly_spend_minor: number;
  proposed_monthly_spend_minor: number;
}

export interface SavedPlan {
  scenario: SavingsScenario;
  adjustments: ScenarioAdjustment[];
}

export interface SavePlanInput {
  name: string;
  strategy: ScenarioStrategy;
  targetMonthlySavingsMinor: MinorUnits;
  currency: string;
  /** Only categories the plan changes need to be stored. */
  adjustments: readonly {
    categoryId: string;
    currentMonthlySpendMinor: MinorUnits;
    proposedMonthlySpendMinor: MinorUnits;
  }[];
}

function toScenario(row: ScenarioRow): SavingsScenario {
  return {
    id: row.id,
    name: row.name,
    goalId: row.goal_id,
    strategy: row.strategy,
    targetMonthlySavingsMinor: row.target_monthly_savings_minor,
    currency: row.currency,
    createdAt: row.created_at,
  };
}

function toAdjustment(row: AdjustmentRow): ScenarioAdjustment {
  return {
    id: row.id,
    scenarioId: row.scenario_id,
    categoryId: row.category_id,
    currentMonthlySpendMinor: row.current_monthly_spend_minor,
    proposedMonthlySpendMinor: row.proposed_monthly_spend_minor,
  };
}

/**
 * Saved plans: the spending targets a user chose to follow for a goal. They are suggestions the
 * user opted into, not records of money saved; transactions remain the only source of actuals.
 */
export function createSavingsScenarioRepository(db: SqlDriver, deps: DbDeps) {
  return {
    async getForGoal(goalId: string): Promise<SavedPlan | null> {
      const row = await db.first<ScenarioRow>('SELECT * FROM savings_scenarios WHERE goal_id = ?', [
        goalId,
      ]);
      if (!row) return null;
      const adjustments = await db.all<AdjustmentRow>(
        'SELECT * FROM scenario_adjustments WHERE scenario_id = ? ORDER BY category_id',
        [row.id],
      );
      return { scenario: toScenario(row), adjustments: adjustments.map(toAdjustment) };
    },

    /** Goal ids that have a saved plan. */
    async goalIdsWithPlans(): Promise<string[]> {
      const rows = await db.all<{ goal_id: string }>(
        'SELECT goal_id FROM savings_scenarios WHERE goal_id IS NOT NULL',
      );
      return rows.map((r) => r.goal_id);
    },

    /** Saves the plan for a goal, replacing any earlier one atomically. */
    async saveForGoal(goalId: string, input: SavePlanInput): Promise<SavedPlan> {
      return db.transaction(async (tx) => {
        const goal = await tx.first<{ currency: string }>(
          'SELECT currency FROM savings_goals WHERE id = ?',
          [goalId],
        );
        if (!goal) throw new ValidationError('Choose an existing goal');
        if (goal.currency !== input.currency) {
          throw new ValidationError('The plan currency must match the goal');
        }

        const scenario = parseOrThrow(() =>
          SavingsScenarioSchema.parse({
            id: deps.generateId(),
            name: input.name,
            goalId,
            strategy: input.strategy,
            targetMonthlySavingsMinor: input.targetMonthlySavingsMinor,
            currency: input.currency,
            createdAt: deps.now(),
          }),
        );
        const adjustments = input.adjustments.map((a) =>
          parseOrThrow(() =>
            ScenarioAdjustmentSchema.parse({
              ...a,
              id: deps.generateId(),
              scenarioId: scenario.id,
            }),
          ),
        );

        await tx.run('DELETE FROM savings_scenarios WHERE goal_id = ?', [goalId]);
        await tx.run(
          `INSERT INTO savings_scenarios (id, name, goal_id, strategy, target_monthly_savings_minor, currency, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            scenario.id,
            scenario.name,
            goalId,
            scenario.strategy,
            scenario.targetMonthlySavingsMinor,
            scenario.currency,
            scenario.createdAt,
          ],
        );
        for (const a of adjustments) {
          await tx.run(
            `INSERT INTO scenario_adjustments (id, scenario_id, category_id, current_monthly_spend_minor, proposed_monthly_spend_minor)
             VALUES (?, ?, ?, ?, ?)`,
            [
              a.id,
              a.scenarioId,
              a.categoryId,
              a.currentMonthlySpendMinor,
              a.proposedMonthlySpendMinor,
            ],
          );
        }
        return { scenario, adjustments };
      });
    },

    async deleteForGoal(goalId: string): Promise<void> {
      await db.run('DELETE FROM savings_scenarios WHERE goal_id = ?', [goalId]);
    },
  };
}

export type SavingsScenarioRepository = ReturnType<typeof createSavingsScenarioRepository>;
